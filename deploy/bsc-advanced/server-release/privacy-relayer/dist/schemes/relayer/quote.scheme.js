import { Ajv } from "ajv";
// AJV schema for validation
const ajv = new Ajv();
const quoteSchema = {
    type: "object",
    properties: {
        chainId: { type: ["string", "number"] },
        amount: { type: ["string"] },
        asset: { type: ["string"] },
        recipient: { type: ["string"], nullable: true },
        extraGas: { type: "boolean" }
    },
    required: ["chainId", "amount", "asset"],
};
export const validateQuoteBody = ajv.compile(quoteSchema);
//# sourceMappingURL=quote.scheme.js.map