import type { NextFunction, Request, RequestHandler, Response } from 'express';

/**
 * Express 4 не ловит rejected promise из async-хендлера сам — без этой обёртки
 * любая упавшая (например, из-за обрыва соединения с БД) async-ручка превращается
 * в unhandled rejection и валит весь процесс, а не просто отвечает 500.
 */
export function asyncHandler(
  handler: (req: Request, res: Response, next: NextFunction) => Promise<void>,
): RequestHandler {
  return (req, res, next) => {
    handler(req, res, next).catch(next);
  };
}
