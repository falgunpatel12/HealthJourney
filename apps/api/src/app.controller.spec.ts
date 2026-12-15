
import { Test, TestingModule } from '@nestjs/testing';
import { AppController } from './app.controller';
import { AppService } from './app.service';

describe('AppController', () => {
  let appController: AppController;

  const mockAppService = {
    getHello: jest.fn().mockReturnValue('Hello World!'),
    getHealth: jest.fn().mockResolvedValue({
      status: 'ok',
      database: 'connected',
      timestamp: '2026-01-01T00:00:00.000Z',
    }),
  };

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [
        {
          provide: AppService,
          useValue: mockAppService,
        },
      ],
    }).compile();

    appController = app.get<AppController>(AppController);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should return Hello World', () => {
    expect(appController.getHello()).toBe('Hello World!');
  });

  it('should return the health status', async () => {
    await expect(appController.getHealth()).resolves.toEqual({
      status: 'ok',
      database: 'connected',
      timestamp: '2026-01-01T00:00:00.000Z',
    });
  });
});