import * as cdk from "aws-cdk-lib";
import * as apigwv2 from "aws-cdk-lib/aws-apigatewayv2";
import * as integrations from "aws-cdk-lib/aws-apigatewayv2-integrations";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import * as events from "aws-cdk-lib/aws-events";
import * as targets from "aws-cdk-lib/aws-events-targets";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as lambdaNode from "aws-cdk-lib/aws-lambda-nodejs";
import * as sns from "aws-cdk-lib/aws-sns";
import * as subs from "aws-cdk-lib/aws-sns-subscriptions";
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
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    const alertTopic = new sns.Topic(this, "ConnectionAlerts", {
      displayName: "FogModeConnectionAlerts",
    });

    const alertEmail = this.node.tryGetContext("alertEmail") as string | undefined;
    if (alertEmail) {
      alertTopic.addSubscription(new subs.EmailSubscription(alertEmail));
    }

    // Compiled stack lives in infra/dist/lib — backend is Project/backend
    const backendDir = path.join(__dirname, "..", "..", "..", "backend");
    const depsLockFilePath = path.join(backendDir, "package-lock.json");

    const telegramBotToken =
      (this.node.tryGetContext("telegramBotToken") as string | undefined) ??
      process.env.TELEGRAM_BOT_TOKEN ??
      "";
    const telegramWebhookSecret =
      (this.node.tryGetContext("telegramWebhookSecret") as string | undefined) ??
      process.env.TELEGRAM_WEBHOOK_SECRET ??
      "";

    const commonEnv = {
      FOGMODE_TABLE: table.tableName,
      ALERT_TOPIC_ARN: alertTopic.topicArn,
      TELEGRAM_BOT_TOKEN: telegramBotToken,
      TELEGRAM_WEBHOOK_SECRET: telegramWebhookSecret,
    };

    const nodeBundling = {
      format: lambdaNode.OutputFormat.ESM,
      target: "node20",
      externalModules: ["@aws-sdk/*"],
    };

    const apiFn = new lambdaNode.NodejsFunction(this, "ApiHandler", {
      entry: path.join(backendDir, "src/handlers/api.ts"),
      handler: "handler",
      runtime: lambda.Runtime.NODEJS_20_X,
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
      runtime: lambda.Runtime.NODEJS_20_X,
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
      runtime: lambda.Runtime.NODEJS_20_X,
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
      corsPreflight: {
        allowHeaders: ["*"],
        allowMethods: [
          apigwv2.CorsHttpMethod.GET,
          apigwv2.CorsHttpMethod.POST,
          apigwv2.CorsHttpMethod.OPTIONS,
        ],
        allowOrigins: ["*"],
      },
    });

    httpApi.addRoutes({
      path: "/{proxy+}",
      methods: [apigwv2.HttpMethod.ANY],
      integration: new integrations.HttpLambdaIntegration("ApiIntegration", apiFn),
    });

    httpApi.addRoutes({
      path: "/telegram/webhook",
      methods: [apigwv2.HttpMethod.POST],
      integration: new integrations.HttpLambdaIntegration(
        "TelegramIntegration",
        telegramFn
      ),
    });

    new events.Rule(this, "EvaluateEveryMinute", {
      schedule: events.Schedule.rate(cdk.Duration.minutes(1)),
      targets: [new targets.LambdaFunction(evalFn)],
    });

    const webhookBase = `${httpApi.apiEndpoint}/telegram/webhook`;
    const webhookUrl = telegramWebhookSecret
      ? `${webhookBase}?secret=${telegramWebhookSecret}`
      : webhookBase;

    new cdk.CfnOutput(this, "ApiUrl", { value: httpApi.apiEndpoint });
    new cdk.CfnOutput(this, "TelegramWebhookUrl", { value: webhookUrl });
    new cdk.CfnOutput(this, "AlertTopicArn", { value: alertTopic.topicArn });
    new cdk.CfnOutput(this, "TableName", { value: table.tableName });
  }
}