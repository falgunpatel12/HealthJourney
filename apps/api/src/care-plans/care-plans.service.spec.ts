import { Test, TestingModule } from '@nestjs/testing';
import { CarePlansService } from './care-plans.service';

describe('CarePlansService', () => {
  let service: CarePlansService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [CarePlansService],
    }).compile();

    service = module.get<CarePlansService>(CarePlansService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
