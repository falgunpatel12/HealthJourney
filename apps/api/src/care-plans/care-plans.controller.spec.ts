import { Test, TestingModule } from '@nestjs/testing';
import { CarePlansController } from './care-plans.controller';
import { CarePlansService } from './care-plans.service';

describe('CarePlansController', () => {
  let controller: CarePlansController;
  const carePlansServiceMock = {
    create: jest.fn(),
    findAll: jest.fn(),
    findOne: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [CarePlansController],
      providers: [
        { provide: CarePlansService, useValue: carePlansServiceMock },
      ],
    }).compile();

    controller = module.get<CarePlansController>(CarePlansController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
