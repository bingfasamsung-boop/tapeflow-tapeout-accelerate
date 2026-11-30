import { Ajv } from "ajv";
// AJV schema for validation
const ajv = new Ajv();
const detailsRequestSchema = {
    type: "object",
    properties: {
        "chainId": { "type": "string" },
        "assetAddress": { "type": "string" },
    },
    required: ["chainId", "assetAddress"],
};
export const validateDetailsQuerystring = ajv.compile(detailsRequestSchema);
//# sourceMappingURL=details.scheme.js.map