import type { Server } from 'http';
import { INestApplication } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DomainErrorFilter } from '../../../common/filters/domain-error.filter';
import {
  STOCK_CLASSIFICATION_REPOSITORY,
  STOCK_CLASSIFIER_SERVICE,
} from '../constants/tokens';
import { StockClassification } from '../domain/entities/stock-classification.entity';
import { GetOrFetchStockClassificationUseCase } from '../use-cases/get-or-fetch-stock-classification.use-case';
import { StockClassificationController } from './stock-classification.controller';

describe('StockClassificationController', () => {
  let app: INestApplication;
  const classify = jest.fn();
  const server = () => app.getHttpServer() as Server;
  const classification = (
    industryGroup: string | null,
    sector: string | null = 'Technology',
    industry: string | null = 'Consumer Electronics',
  ) =>
    StockClassification.create({
      ticker: 'AAPL',
      sector,
      industry,
      industryKey: 'consumer-electronics',
      industryGroup,
    });

  beforeEach(async () => {
    classify.mockReset();
    const moduleRef = await Test.createTestingModule({
      controllers: [StockClassificationController],
      providers: [
        {
          provide: GetOrFetchStockClassificationUseCase,
          useValue: { execute: classify },
        },
        { provide: APP_FILTER, useClass: DomainErrorFilter },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('returns the sector, industry and industry group of a classified symbol', async () => {
    classify.mockResolvedValue(classification('Technology Hardware'));

    const response = await request(server())
      .get('/stock-classification/AAPL')
      .expect(200);

    expect(response.body).toEqual({
      symbol: 'AAPL',
      sector: 'Technology',
      industry: 'Consumer Electronics',
      industryGroup: 'Technology Hardware',
    });
    expect(classify).toHaveBeenCalledWith('AAPL');
  });

  it('returns a null industry group when the symbol has none', async () => {
    classify.mockResolvedValue(classification(null));

    const response = await request(server())
      .get('/stock-classification/AAPL')
      .expect(200);

    expect(response.body).toEqual({
      symbol: 'AAPL',
      sector: 'Technology',
      industry: 'Consumer Electronics',
      industryGroup: null,
    });
  });

  it('returns a null sector and industry when the symbol has none', async () => {
    classify.mockResolvedValue(classification(null, null, null));

    const response = await request(server())
      .get('/stock-classification/AAPL')
      .expect(200);

    expect(response.body).toEqual({
      symbol: 'AAPL',
      sector: null,
      industry: null,
      industryGroup: null,
    });
  });

  it('responds 500 when the classifier throws', async () => {
    classify.mockRejectedValue(new Error('classifier offline'));

    await request(server()).get('/stock-classification/AAPL').expect(500);
  });

  it('rejects an invalid symbol with 400', async () => {
    await request(server()).get('/stock-classification/%20').expect(400);
    expect(classify).not.toHaveBeenCalled();
  });

  it('answers 400 for a Symbol-valid ticker the classifier cannot take, without calling it', async () => {
    const classifier = { classify: jest.fn() };
    const moduleRef = await Test.createTestingModule({
      controllers: [StockClassificationController],
      providers: [
        GetOrFetchStockClassificationUseCase,
        {
          provide: STOCK_CLASSIFICATION_REPOSITORY,
          useValue: { findByTicker: jest.fn().mockResolvedValue(null) },
        },
        { provide: STOCK_CLASSIFIER_SERVICE, useValue: classifier },
        { provide: APP_FILTER, useClass: DomainErrorFilter },
      ],
    }).compile();
    const realApp = moduleRef.createNestApplication();
    await realApp.init();

    await request(realApp.getHttpServer() as Server)
      .get('/stock-classification/%5EGSPC')
      .expect(400);

    expect(classifier.classify).not.toHaveBeenCalled();
    await realApp.close();
  });
});
