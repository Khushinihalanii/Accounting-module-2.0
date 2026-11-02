export function successResponse(res, data = {}, messageOrStatusCode = 200, maybeStatusCode = 200) {
  const statusCode =
    typeof messageOrStatusCode === 'number'
      ? messageOrStatusCode
      : typeof maybeStatusCode === 'number'
      ? maybeStatusCode
      : 200;

  const payload = {
    success: true,
    data,
  };

  if (typeof messageOrStatusCode === 'string') {
    payload.message = messageOrStatusCode;
  }

  return res.status(statusCode).json(payload);
}

export function errorResponse(res, message = 'An error occurred', code = 'INTERNAL_ERROR', statusCode = 500, details = null) {
  const payload = {
    success: false,
    error: {
      code,
      message,
    },
  };

  if (details) {
    payload.error.details = details;
  }

  return res.status(statusCode).json(payload);
}
