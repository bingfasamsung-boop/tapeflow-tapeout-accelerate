import { NextFunction, Request, Response } from "express";
/**
 * Middleware to attach a marshaller function to the response locals.
 * This function formats the response data in a standardized way.
 *
 * @param {Request} _req - Express request object (unused).
 * @param {Response} res - Express response object.
 * @param {NextFunction} next - Express next function.
 */
export declare function marshalResponseMiddleware(_req: Request, res: Response, next: NextFunction): void;
/**
 * Middleware to handle errors and send appropriate responses.
 *
 * @param {Error} err - The error object.
 * @param {Request} _req - Express request object (unused).
 * @param {Response} res - Express response object.
 * @param {NextFunction} next - Express next function.
 */
export declare function errorHandlerMiddleware(err: Error, _req: Request, res: Response, next: NextFunction): void;
/**
 * Middleware to handle 404 (Not Found) responses.
 * If no response has been sent, it returns a 404 error.
 *
 * @param {Request} _req - Express request object (unused).
 * @param {Response} res - Express response object.
 * @param {NextFunction} next - Express next function.
 */
export declare function notFoundMiddleware(_req: Request, res: Response, next: NextFunction): void;
//# sourceMappingURL=base.d.ts.map