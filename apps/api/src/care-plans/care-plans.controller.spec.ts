import { Test, TestingModule } from '@nestjs/testing';
import { CarePlansController } from './care-plans.controller';

describe('CarePlansController', () => {
  let controller: CarePlansController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [CarePlansController],
    }).compile();

    controller = module.get<CarePlansController>(CarePlansController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
