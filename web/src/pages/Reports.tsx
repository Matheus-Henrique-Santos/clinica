import { useState } from 'react';
import { BarChart3, Download, Loader } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardContent } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { useAuth } from '../hooks/useAuth';
import { reportsService, downloadFile } from '../services/reports.service';

export function ReportsPage() {
  const { user } = useAuth();
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [loadingReport, setLoadingReport] = useState<string | null>(null);

  const handleDownload = async (
    reportType: 'appointments' | 'financial' | 'professionals',
    format: 'excel' | 'pdf'
  ) => {
    try {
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
    } catch (error) {
      console.error('Erro ao baixar relatório:', error);
    } finally {
      setLoadingReport(null);
    }
  };

  const reports = [
    {
      id: 'appointments',
      title: 'Relatório de Agendamentos',
      description: 'Lista completa de agendamentos com status e duração',
    },
    {
      id: 'financial',
      title: 'Relatório Financeiro',
      description: 'Análise financeira com totalizações por período',
    },
    {
      id: 'professionals',
      title: 'Relatório de Profissionais',
      description: 'Performance e faturamento por profissional',
    },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex items-center gap-3 mb-8">
        <BarChart3 className="h-8 w-8 text-blue-600 dark:text-blue-400" />
        <h1 className="text-3xl font-bold text-slate-900 dark:text-white">
          Relatórios
        </h1>
      </div>

      <Card className="mb-8">
        <CardHeader>
          <CardTitle>Filtros</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">
                Data Inicial
              </label>
              <Input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">
                Data Final
              </label>
              <Input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {reports.map((report) => (
          <Card key={report.id} className="hover:shadow-md transition-shadow">
            <CardContent className="pt-6">
              <h3 className="font-semibold text-slate-900 dark:text-white mb-2">
                {report.title}
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400 mb-6">
                {report.description}
              </p>
              <div className="space-y-2">
                <Button
                  variant="outline"
                  className="w-full"
                  onClick={() => handleDownload(report.id as any, 'excel')}
                  disabled={loadingReport === `${report.id}-excel`}
                >
                  {loadingReport === `${report.id}-excel` ? (
                    <Loader className="h-4 w-4 mr-2 animate-spin" />
                  ) : (
                    <Download className="h-4 w-4 mr-2" />
                  )}
                  Excel
                </Button>
                <Button
                  variant="outline"
                  className="w-full"
                  onClick={() => handleDownload(report.id as any, 'pdf')}
                  disabled={loadingReport === `${report.id}-pdf`}
                >
                  {loadingReport === `${report.id}-pdf` ? (
                    <Loader className="h-4 w-4 mr-2 animate-spin" />
                  ) : (
                    <Download className="h-4 w-4 mr-2" />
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
