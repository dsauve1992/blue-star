import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { MarketDataModule } from './modules/market-data/market-data.module';
import { StockAnalysisModule } from './modules/stock-analysis/stock-analysis.module';
import { ThemesModule } from './modules/themes/themes.module';
import { WatchlistModule } from './modules/watchlist/watchlist.module';
import { AuthModule } from './modules/auth/auth.module';
import { SectorRotationModule } from './modules/sector-rotation/sector-rotation.module';
import { FundamentalModule } from './modules/fundamental/fundamental.module';
import { NotificationModule } from './modules/notification/notification.module';
import { WatchlistMonitoringModule } from './modules/watchlist-monitoring/watchlist-monitoring.module';
import { MarketHealthModule } from './modules/market-health/market-health.module';
import { MarketBreadthModule } from './modules/market-breadth/market-breadth.module';
import { StockClassificationModule } from './modules/stock-classification/stock-classification.module';
import { BrokerageModule } from './modules/brokerage/brokerage.module';
import { PotentScanModule } from './modules/potent-scan/potent-scan.module';
import { AuthGuard } from './modules/auth/auth.guard';
import { ScheduleModule } from '@nestjs/schedule';
import { DatabaseModule } from './config/database.module';
import { DomainErrorFilter } from './common/filters/domain-error.filter';
import { StartupService } from './startup.service';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    ...(process.env.CRON_ENABLED === 'false' ? [] : [ScheduleModule.forRoot()]),
    DatabaseModule,
    MarketDataModule,
    StockAnalysisModule,
    ThemesModule,
    WatchlistModule,
    AuthModule,
    SectorRotationModule,
    FundamentalModule,
    NotificationModule,
    WatchlistMonitoringModule,
    MarketHealthModule,
    MarketBreadthModule,
    StockClassificationModule,
    BrokerageModule,
    PotentScanModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    StartupService,
    {
      provide: APP_GUARD,
      useClass: AuthGuard,
    },
    {
      provide: APP_FILTER,
      useClass: DomainErrorFilter,
    },
  ],
})
export class AppModule {}
