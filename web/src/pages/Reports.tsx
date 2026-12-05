import { useState } from 'react';
import { BarChart3, Download, Loader } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardContent } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { useAuth } from '../hooks/useAuth';
import { reportsService, downloadFile } from '../services/reports.service';
import { PageHeader } from '../components/layout/PageHeader';
import { UserRole } from '../types';

export function ReportsPage() {
  const { user } = useAuth();
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [loadingReport, setLoadingReport] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const hasPeriod = startDate !== '' && endDate !== '';

  const handleDownload = async (
    reportType: 'appointments' | 'financial' | 'professionals',
    format: 'excel' | 'pdf'
  ) => {
    try {
      setError(null);
      setLoadingReport(`${reportType}-${format}`);
      const params = { startDate, endDate };
      let blob: Blob;

      if (reportType === 'appointments') {
        blob = await (format === 'excel'
          ? reportsService.downloadAppointmentsExcel(user?.clinicId || '', params)
          : reportsService.downloadAppointmentsPdf(user?.clinicId || '', params));
      } else if (reportType === 'financial') {
        blob = await (format === 'excel'
          ? reportsService.downloadFinancialExcel(user?.clinicId || '', params)
          : reportsService.downloadFinancialPdf(user?.clinicId || '', params));
      } else {
        blob = await (format === 'excel'
          ? reportsService.downloadProfessionalsExcel(user?.clinicId || '', params)
          : reportsService.downloadProfessionalsPdf(user?.clinicId || '', params));
      }

      const filename = `relatorio_${reportType}_${new Date().getTime()}.${format === 'excel' ? 'xlsx' : 'pdf'}`;
      downloadFile(blob, filename);
    } catch (caught) {
      setError(await reportErrorMessage(caught));
    } finally {
      setLoadingReport(null);
    }
  };

  // Revenue reports are owner-only on the API; the rest of the staff only
  // sees the appointments report.
  const seesRevenue = user?.role === UserRole.CLINIC_OWNER || user?.role === UserRole.ADMIN;
  const reports = [
    {
      id: 'appointments',
      title: 'Relatório de Agendamentos',
      description: 'Lista completa de agendamentos com status e duração',
      revenue: false,
    },
    {
      id: 'financial',
      title: 'Relatório Financeiro',
      description: 'Análise financeira com totalizações por período',
      revenue: true,
    },
    {
      id: 'professionals',
      title: 'Relatório de Profissionais',
      description: 'Performance e faturamento por profissional',
      revenue: true,
    },
  ].filter((report) => seesRevenue || !report.revenue);

  return (
    <div>
      <PageHeader title="Relatórios" icon={BarChart3} />

      <Card className="mb-8">
        <CardHeader>
          <CardTitle>Filtros</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="report-start" className="block text-sm font-medium text-fg-muted mb-2">
                Data Inicial
              </label>
              <Input
                id="report-start"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="report-end" className="block text-sm font-medium text-fg-muted mb-2">
                Data Final
              </label>
              <Input
                id="report-end"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </div>
          </div>
          {!hasPeriod && (
            <p className="mt-3 text-sm text-fg-muted">Escolha as duas datas para baixar os relatórios.</p>
          )}
          {error && (
            <p role="alert" className="mt-3 text-sm text-danger-600 dark:text-danger-400">
              {error}
            </p>
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {reports.map((report) => (
          <Card key={report.id} className="transition-shadow hover:shadow-lg">
            <CardContent className="pt-6">
              <h3 className="font-semibold text-fg mb-2">
                {report.title}
              </h3>
              <p className="text-sm text-fg-muted mb-6">
                {report.description}
              </p>
              <div className="space-y-2">
                <Button
                  variant="outline"
                  className="w-full"
                  onClick={() => handleDownload(report.id as any, 'excel')}
                  disabled={!hasPeriod || loadingReport === `${report.id}-excel`}
                >
                  {loadingReport === `${report.id}-excel` ? (
                    <Loader className="h-4 w-4 mr-2 animate-spin" />
                  ) : (
                    <Download aria-hidden="true" />
                  )}
                  Excel
                </Button>
                <Button
                  variant="outline"
                  className="w-full"
                  onClick={() => handleDownload(report.id as any, 'pdf')}
                  disabled={!hasPeriod || loadingReport === `${report.id}-pdf`}
                >
                  {loadingReport === `${report.id}-pdf` ? (
                    <Loader className="h-4 w-4 mr-2 animate-spin" />
                  ) : (
                    <Download aria-hidden="true" />
                  )}
                  PDF
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

/**
 * Reports are downloaded as blobs, so an API error arrives as a Blob too:
 * read it back as JSON to show Nest's message (e.g. "Nenhum agendamento
 * encontrado para este período").
 */
async function reportErrorMessage(error: unknown): Promise<string> {
  const data = (error as { response?: { data?: unknown } })?.response?.data;
  let body: unknown = data;
  if (data instanceof Blob) {
    try {
      body = JSON.parse(await data.text());
    } catch {
      body = undefined;
    }
  }
  const message = (body as { message?: unknown } | undefined)?.message;
  if (Array.isArray(message)) return message.join('. ');
  if (typeof message === 'string' && message !== '') return message;
  return 'Não foi possível gerar o relatório. Tente novamente.';
}
