import { BadRequestException, Controller, Get, Param } from '@nestjs/common';
import { Symbol } from '../../../shared/value-objects/symbol';
import { GetOrFetchStockClassificationUseCase } from '../use-cases/get-or-fetch-stock-classification.use-case';

export interface GetStockClassificationApiResponseDto {
  symbol: string;
  sector: string | null;
  industry: string | null;
  industryGroup: string | null;
}

@Controller('stock-classification')
export class StockClassificationController {
  constructor(
    private readonly getOrFetchClassification: GetOrFetchStockClassificationUseCase,
  ) {}

  @Get(':symbol')
  async getStockClassification(
    @Param('symbol') rawSymbol: string,
  ): Promise<GetStockClassificationApiResponseDto> {
    let symbol: Symbol;
    try {
      symbol = Symbol.of(rawSymbol);
    } catch (error) {
      throw new BadRequestException(
        error instanceof Error ? error.message : 'Invalid symbol',
      );
    }

    const classification = await this.getOrFetchClassification.execute(
      symbol.value,
    );
    return {
      symbol: symbol.value,
      sector: classification.sector,
      industry: classification.industry,
      industryGroup: classification.industryGroup,
    };
  }
}
