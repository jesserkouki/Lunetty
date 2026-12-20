import { ArgumentsHost, BadRequestException, Logger } from '@nestjs/common';
import { ApiExceptionFilter } from './api-exception.filter';

describe('ApiExceptionFilter', () => {
  let response: {
    setHeader: jest.Mock;
    status: jest.Mock;
    json: jest.Mock;
  };
  let request: { method: string; path: string };
  let host: ArgumentsHost;

  beforeEach(() => {
    response = {
      setHeader: jest.fn(),
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    };
    request = { method: 'GET', path: '/api/v1/stores/store-id/inventory' };
    host = {
      switchToHttp: () => ({
        getRequest: () => request,
        getResponse: () => response,
      }),
    } as unknown as ArgumentsHost;
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('logs server errors and returns a correlation reference', () => {
    const logger = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    const exception = new Error('database connection failed');

    new ApiExceptionFilter().catch(exception, host);

    const payload = response.json.mock.calls[0][0];
    expect(response.status).toHaveBeenCalledWith(500);
    expect(response.setHeader).toHaveBeenCalledWith(
      'X-Correlation-Id',
      payload.correlationId,
    );
    expect(payload.message).toContain(payload.correlationId);
    expect(logger).toHaveBeenCalledWith(
      expect.stringContaining('database connection failed'),
      exception.stack,
    );
  });

  it('preserves client error responses without generating a server reference', () => {
    const exception = new BadRequestException('Invalid input');

    new ApiExceptionFilter().catch(exception, host);

    expect(response.status).toHaveBeenCalledWith(400);
    expect(response.json).toHaveBeenCalledWith(exception.getResponse());
    expect(response.setHeader).not.toHaveBeenCalled();
  });
});
