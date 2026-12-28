import type { ExportDTO } from '../dtos/export-dto.ts';

export interface IExportService {
  exportMonth(userId: number, shopId: number, month: string): Promise<ExportDTO>;
}
