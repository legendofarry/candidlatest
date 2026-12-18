import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireFirebaseAuth, requireVerifiedFirebaseAuth } from "@/integrations/firebase/auth-middleware";

export const getMyBilling = createServerFn({ method: "POST" })
  .middleware([requireFirebaseAuth])
  .handler(async ({ context }) => {
    const { getMyBillingSummary, readBillingConfig } = await import("./billing.server");
    const [summary, config] = await Promise.all([getMyBillingSummary(context.userId), readBillingConfig()]);
    return {
      ...summary,
      packages: config.packages,
      paymentConfigured: config.manual_mpesa.enabled && Boolean(config.manual_mpesa.business_number && config.manual_mpesa.mode),
      paymentDetails: config.manual_mpesa,
    };
  });

export const createMyPaymentRequest = createServerFn({ method: "POST" })
  .middleware([requireVerifiedFirebaseAuth])
  .validator((input: unknown) => z.object({ tier: z.literal("premium"), renewal: z.boolean().default(false) }).parse(input))
  .handler(async ({ data, context }) => {
    const { createManualPaymentRequest } = await import("./billing.server");
    return createManualPaymentRequest(context.userId, data.tier, data.renewal);
  });

export const submitMyPayment = createServerFn({ method: "POST" })
  .middleware([requireVerifiedFirebaseAuth])
  .validator((input: unknown) => z.object({
    paymentId: z.string().uuid(),
    transactionCode: z.string().trim().regex(/^[A-Za-z0-9]{8,12}$/),
    payerPhone: z.string().trim().max(20).nullable().optional(),
    payerProvider: z.enum(["mpesa", "airtel"]).nullable().optional(),
    payerName: z.string().trim().max(80).nullable().optional(),
  }).parse(input))
  .handler(async ({ data, context }) => {
    const { submitManualPayment } = await import("./billing.server");
    return submitManualPayment(context.userId, data.paymentId, data.transactionCode, data.payerPhone ?? null, {
      provider: data.payerProvider ?? null,
      name: data.payerName ?? null,
    });
  });

export const saveMyPayerProfile = createServerFn({ method: "POST" })
  .middleware([requireVerifiedFirebaseAuth])
  .validator((input: unknown) => z.object({
    provider: z.enum(["mpesa", "airtel"]),
    phone: z.string().trim().min(1).max(20),
    accountName: z.string().trim().min(1).max(80),
  }).parse(input))
  .handler(async ({ data, context }) => {
    const { saveMyPayerProfile: save } = await import("./billing.server");
    return save(context.userId, data);
  });

export const cancelMyPaymentRequest = createServerFn({ method: "POST" })
  .middleware([requireVerifiedFirebaseAuth])
  .validator((input: unknown) => z.object({ paymentId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { cancelManualPaymentRequest } = await import("./billing.server");
    return cancelManualPaymentRequest(context.userId, data.paymentId);
  });

export const requestMyBasicDowngrade = createServerFn({ method: "POST" })
  .middleware([requireVerifiedFirebaseAuth])
  .handler(async ({ context }) => {
    const { requestBasicDowngrade } = await import("./billing.server");
    return requestBasicDowngrade(context.userId);
  });

