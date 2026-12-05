import { useQuery } from '@tanstack/react-query';
import { professionalsService } from '../services/professionals.service';

/**
 * The signed-in user's active professional profile in the clinic. Only
 * professionals write in the chart, whatever their role (an owner may or
 * may not also see patients).
 */
export function useMyProfessional(clinicId: string, userId?: string) {
  const query = useQuery({
    queryKey: ['professionals', clinicId],
    queryFn: () => professionalsService.list(clinicId),
    enabled: !!clinicId && !!userId,
  });
  const professional = query.data?.find((p) => p.userId === userId && p.isActive !== false);
  return { professional, isLoading: query.isLoading };
}
