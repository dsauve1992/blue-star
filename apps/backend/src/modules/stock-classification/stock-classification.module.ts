import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../config/database.module';
import {
  STOCK_CLASSIFICATION_REPOSITORY,
  STOCK_CLASSIFIER_SERVICE,
} from './constants/tokens';
import { StockClassificationRepositoryImpl } from './infrastructure/repositories/stock-classification.repository';
import { PythonStockClassifierService } from './infrastructure/services/python-stock-classifier.service';
import { StockClassificationController } from './api/stock-classification.controller';
import { GetIndustryGroupsForTickersUseCase } from './use-cases/get-industry-groups-for-tickers.use-case';
import { GetOrFetchStockClassificationUseCase } from './use-cases/get-or-fetch-stock-classification.use-case';

@Module({
  imports: [DatabaseModule],
  controllers: [StockClassificationController],
  providers: [
    {
      provide: STOCK_CLASSIFICATION_REPOSITORY,
      useClass: StockClassificationRepositoryImpl,
    },
    {
      provide: STOCK_CLASSIFIER_SERVICE,
      useClass: PythonStockClassifierService,
    },
    GetOrFetchStockClassificationUseCase,
    GetIndustryGroupsForTickersUseCase,
  ],
  exports: [
    GetOrFetchStockClassificationUseCase,
    GetIndustryGroupsForTickersUseCase,
  ],
})
export class StockClassificationModule {}

export { GetOrFetchStockClassificationUseCase } from './use-cases/get-or-fetch-stock-classification.use-case';
export { GetIndustryGroupsForTickersUseCase } from './use-cases/get-industry-groups-for-tickers.use-case';
export { GICS_INDUSTRY_GROUPS } from './domain/value-objects/gics-industry-group';
export type { GicsIndustryGroup } from './domain/value-objects/gics-industry-group';
