/**
 * @redditech/reddi-ui: the shared due-diligence component catalog (#74).
 * Pure TypeScript + zod: no React, DOM or React Native, so servers, agents and both apps import it.
 * Web components live at "@redditech/reddi-ui/react".
 */
export * from "./types.ts";
export * from "./components.ts";
export * from "./validate.ts";
export * from "./catalog.ts";
export * from "./messages.ts";
export * from "./board.ts";
export * from "./format.ts";
export { proseParts, type ProsePart } from "./prose.ts";
export { verifyReceipt, base58, type ReceiptCheck, type ReceiptFacts } from "./receipt.ts";
