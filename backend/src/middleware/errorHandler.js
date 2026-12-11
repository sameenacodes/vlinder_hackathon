export function errorHandler(err, req, res, _next) {
  console.error('[API Error]', err);

  if (err?.name === 'ZodError') {
    return res.status(400).json({
      error: 'Validation failed',
      details: err.flatten(),
    });
  }

  if (err?.code === 'P2002') {
    return res.status(409).json({
      error: 'Duplicate record violates uniqueness constraint.',
    });
  }

  if (err?.code === 'P2025') {
    return res.status(404).json({
      error: 'Requested record was not found.',
    });
  }

  const status = err.statusCode || err.status || 500;
  return res.status(status).json({
    error: err.message || 'Internal server error',
  });
}
