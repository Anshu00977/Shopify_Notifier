import type { LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { authenticate } from "~/shopify.server";

export async function loader({ request }: LoaderFunctionArgs) {
    const { admin } = await authenticate.admin(request);

    // Step 1 — find existing webhook
    const listResponse = await admin.graphql(`
    {
      webhookSubscriptions(first: 10, topics: INVENTORY_LEVELS_UPDATE) {
        edges {
          node {
            id
            topic
            endpoint {
              __typename
              ... on WebhookHttpEndpoint {
                callbackUrl
              }
            }
          }
        }
      }
    }
  `);

    const listData = await listResponse.json();
    const edges = listData.data?.webhookSubscriptions?.edges ?? [];

    // Step 2 — delete all existing ones
    for (const edge of edges) {
        await admin.graphql(`
      mutation {
        webhookSubscriptionDelete(id: "${edge.node.id}") {
          deletedWebhookSubscriptionId
          userErrors { message }
        }
      }
    `);
    }

    // Step 3 — create fresh with current URL
    const createResponse = await admin.graphql(`
    mutation {
      webhookSubscriptionCreate(
        topic: INVENTORY_LEVELS_UPDATE
        webhookSubscription: {
          format: JSON
          callbackUrl: "${process.env.SHOPIFY_APP_URL}/webhooks/inventory"
        }
      ) {
        webhookSubscription {
          id
          topic
          endpoint {
            __typename
            ... on WebhookHttpEndpoint {
              callbackUrl
            }
          }
        }
        userErrors { field message }
      }
    }
  `);

    const createData = await createResponse.json();
    return json({
        deleted: edges.length,
        created: createData.data?.webhookSubscriptionCreate,
    });
}