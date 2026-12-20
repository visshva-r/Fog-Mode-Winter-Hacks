import * as cdk from "aws-cdk-lib";
import * as apigwv2 from "aws-cdk-lib/aws-apigatewayv2";
import * as integrations from "aws-cdk-lib/aws-apigatewayv2-integrations";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import * as events from "aws-cdk-lib/aws-events";
import * as targets from "aws-cdk-lib/aws-events-targets";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as lambdaNode from "aws-cdk-lib/aws-lambda-nodejs";
import * as sns from "aws-cdk-lib/aws-sns";
import * as secretsmanager from "aws-cdk-lib/aws-secretsmanager";
import * as subs from "aws-cdk-lib/aws-sns-subscriptions";
import * as sqs from "aws-cdk-lib/aws-sqs";
import { Construct } from "constructs";
import * as path from "path";

export class FogModeStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    const table = new dynamodb.Table(this, "FogModeTable", {
      tableName: "fogmode",
      partitionKey: { name: "pk", type: dynamodb.AttributeType.STRING },
      sortKey: { name: "sk", type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      timeToLiveAttribute: "ttl",
      removalPolicy: cdk.RemovalPolicy.RETAIN,
    });

    table.addGlobalSecondaryIndex({
      indexName: "gsi1",
      partitionKey: { name: "gsi1pk", type: dynamodb.AttributeType.STRING },
      sortKey: { name: "gsi1sk", type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    const alertTopic = new sns.Topic(this, "ConnectionAlerts", {
      displayName: "FogModeConnectionAlerts",
    });

    const alertEmail = this.node.tryGetContext("alertEmail") as
      | string
      | undefined;
    if (alertEmail) {
      alertTopic.addSubscription(new subs.EmailSubscription(alertEmail));
    }

    // Compiled stack lives in infra/dist/lib — backend is Project/backend
    const backendDir = path.join(__dirname, "..", "..", "..", "backend");
    const depsLockFilePath = path.join(backendDir, "package-lock.json");

    const telegramSecretArn =
      (this.node.tryGetContext("telegramSecretArn") as string | undefined) ??
      process.env.TELEGRAM_SECRET_ARN ??
      "";
    const telegramSecret = telegramSecretArn
      ? secretsmanager.Secret.fromSecretCompleteArn(
          this,
          "TelegramCredentials",
          telegramSecretArn
        )
      : undefined;
    const railcoreSecretArn =
      (this.node.tryGetContext("railcoreSecretArn") as string | undefined) ??
      process.env.RAILCORE_SECRET_ARN ??
      "";
    const railcoreSecret = railcoreSecretArn
      ? secretsmanager.Secret.fromSecretCompleteArn(
          this,
          "RailCoreCredentials",
          railcoreSecretArn
        )
      : undefined;
    const telegramBotUsername =
      (this.node.tryGetContext("telegramBotUsername") as string | undefined) ??
      process.env.TELEGRAM_BOT_USERNAME ??
      "fog_mode_bot";

    const commonEnv = {
      FOGMODE_TABLE: table.tableName,
      ALERT_TOPIC_ARN: alertTopic.topicArn,
      TELEGRAM_SECRET_ARN: telegramSecretArn,
      TELEGRAM_BOT_USERNAME: telegramBotUsername,
      RAILCORE_SECRET_ARN: railcoreSecretArn,
    };

    const nodeBundling = {
      format: lambdaNode.OutputFormat.ESM,
      target: "node22",
      externalModules: ["@aws-sdk/*"],
    };

    const apiFn = new lambdaNode.NodejsFunction(this, "ApiHandler", {
      entry: path.join(backendDir, "src/handlers/api.ts"),
      handler: "handler",
      runtime: lambda.Runtime.NODEJS_22_X,
      timeout: cdk.Duration.seconds(30),
      memorySize: 512,
      depsLockFilePath,
      projectRoot: backendDir,
      environment: commonEnv,
      bundling: nodeBundling,
    });

    const evalFn = new lambdaNode.NodejsFunction(this, "EvaluatorHandler", {
      entry: path.join(backendDir, "src/handlers/evaluator.ts"),
      handler: "handler",
      runtime: lambda.Runtime.NODEJS_22_X,
      timeout: cdk.Duration.seconds(60),
      memorySize: 512,
      depsLockFilePath,
      projectRoot: backendDir,
      environment: commonEnv,
      bundling: nodeBundling,
    });

    const telegramFn = new lambdaNode.NodejsFunction(this, "TelegramWebhook", {
      entry: path.join(backendDir, "src/handlers/telegramWebhook.ts"),
      handler: "handler",
      runtime: lambda.Runtime.NODEJS_22_X,
      timeout: cdk.Duration.seconds(15),
      memorySize: 256,
      depsLockFilePath,
      projectRoot: backendDir,
      environment: commonEnv,
      bundling: nodeBundling,
    });

    table.grantReadWriteData(apiFn);
    table.grantReadWriteData(evalFn);
    table.grantReadWriteData(telegramFn);
    alertTopic.grantPublish(apiFn);
    alertTopic.grantPublish(evalFn);

    const httpApi = new apigwv2.HttpApi(this, "FogModeHttpApi", {
      apiName: "fogmode-api",
      createDefaultStage: false,
      corsPreflight: {
        allowHeaders: [
          "authorization",
          "content-type",
          "x-telegram-bot-api-secret-token",
        ],
        allowMethods: [
          apigwv2.CorsHttpMethod.GET,
          apigwv2.CorsHttpMethod.POST,
          apigwv2.CorsHttpMethod.OPTIONS,
        ],
        allowOrigins: [
          "https://fog-mode-winter-hacks-vvam11.amplify.app",
          "https://fog-mode-winter-hacks.amplify.app",
          "http://localhost:5173",
        ],
      },
    });

    httpApi.addRoutes({
      path: "/{proxy+}",
      methods: [apigwv2.HttpMethod.ANY],
      integration: new integrations.HttpLambdaIntegration("ApiIntegration", apiFn),
    });

    httpApi.addStage("DefaultStage", {
      stageName: "$default",
      autoDeploy: true,
      throttle: {
        burstLimit: 40,
        rateLimit: 20,
      },
    });

    httpApi.addRoutes({
      path: "/telegram/webhook",
      methods: [apigwv2.HttpMethod.POST],
      integration: new integrations.HttpLambdaIntegration(
        "TelegramIntegration",
        telegramFn
      ),
    });

    const evalDlq = new sqs.Queue(this, "EvaluatorDlq", {
      retentionPeriod: cdk.Duration.days(7),
    });

    new events.Rule(this, "EvaluateEveryMinute", {
      schedule: events.Schedule.rate(cdk.Duration.minutes(1)),
      targets: [
        new targets.LambdaFunction(evalFn, {
          deadLetterQueue: evalDlq,
          retryAttempts: 2,
        }),
      ],
    });

    const webhookBase = `${httpApi.apiEndpoint}/telegram/webhook`;

    new cdk.CfnOutput(this, "ApiUrl", { value: httpApi.apiEndpoint });
    new cdk.CfnOutput(this, "TelegramWebhookUrl", { value: webhookBase });
    new cdk.CfnOutput(this, "AlertTopicArn", { value: alertTopic.topicArn });
    new cdk.CfnOutput(this, "TableName", { value: table.tableName });
    new cdk.CfnOutput(this, "EvaluatorDlqUrl", { value: evalDlq.queueUrl });

    if (telegramSecret) {
      telegramSecret.grantRead(apiFn);
      telegramSecret.grantRead(evalFn);
      telegramSecret.grantRead(telegramFn);
    }
    if (railcoreSecret) {
      railcoreSecret.grantRead(apiFn);
      railcoreSecret.grantRead(evalFn);
      railcoreSecret.grantRead(telegramFn);
    }
  }
}
