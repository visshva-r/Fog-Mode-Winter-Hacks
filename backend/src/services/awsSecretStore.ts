import {
  GetSecretValueCommand,
  SecretsManagerClient,
} from "@aws-sdk/client-secrets-manager";

const client = new SecretsManagerClient({
  region: process.env.AWS_REGION ?? "ap-south-1",
});

export async function readJsonSecret(secretArn: string): Promise<unknown> {
  const response = await client.send(
    new GetSecretValueCommand({ SecretId: secretArn })
  );
  if (!response.SecretString) {
    throw new Error("Secrets Manager secret has no SecretString");
  }
  return JSON.parse(response.SecretString);
}
