import { Test, TestingModule } from '@nestjs/testing';
import { RoutinesController } from './routines.controller';
import { RoutinesService } from './routines.service';

describe('RoutinesController', () => {
  let controller: RoutinesController;
  const routinesServiceMock = {
    create: jest.fn(),
    findAll: jest.fn(),
    complete: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [RoutinesController],
      providers: [{ provide: RoutinesService, useValue: routinesServiceMock }],
    }).compile();

    controller = module.get<RoutinesController>(RoutinesController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
