import { useEffect, useMemo, useState } from 'react';
import { Printer } from 'lucide-react';
import Modal from '../ui/modal';
import { useAcademicStore } from '../../stores/academic-store';
import type { GetManyStudentResponse } from '../../types/student';
import { convertTermToNumber } from '../../types/academic';
import axiosInstance from '../../lib/axios';
import { showError } from '../../lib/notifications';
import { makeStudentDashboardPrintDocument } from '../../lib/student-dashboard-report-print';

export type ReportKind = 'term' | 'midterm' | 'cumulative';

interface Props {
  student: GetManyStudentResponse | null;
  onClose: () => void;
}

export function makePrintHtml(data: any, student: GetManyStudentResponse, kind: ReportKind, selectedTerm: number, documentTitle?: string): string {
  const reportDocument = makeStudentDashboardPrintDocument(
    [{ report: data, student }],
    kind,
    selectedTerm,
    documentTitle || `${kind} report card - ${data.studentName}`,
    true,
  );
  return reportDocument;
}

export default function StudentReportCardPrintDialog({ student, onClose }: Props) {
  const { currentSession, fetchCurrentSession, getAllSessions } = useAcademicStore();
  const [sessions, setSessions] = useState<string[]>([]);
  const [session, setSession] = useState('');
  const [term, setTerm] = useState(1);
  const [kind, setKind] = useState<ReportKind>('term');
  const [isPrinting, setIsPrinting] = useState(false);

  useEffect(() => {
    if (!student) return;
    void fetchCurrentSession();
    void getAllSessions().then((result: any) => {
      const source = Array.isArray(result) ? result : Array.isArray(result?.data) ? result.data : [];
      const names = source.map((item: any) => item.Current_Session ?? item.current_Session ?? item.name ?? item.Name).filter(Boolean);
      setSessions(names);
    }).catch(() => setSessions([]));
  }, [student?.id]);

  useEffect(() => {
    const current = currentSession?.Current_Session;
    if (current) {
      setSession((value) => value || current);
      setSessions((values) => values.includes(current) ? values : [current, ...values]);
      setTerm(convertTermToNumber(currentSession.Current_Term));
    }
  }, [currentSession]);

  const availableSessions = useMemo(() => [...new Set(sessions)], [sessions]);

  const printReportCard = async () => {
    if (!student || !session) {
      showError('Select an academic session before printing.');
      return;
    }
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      showError('Allow pop-ups for this site to print report cards.');
      return;
    }
    printWindow.document.write('<!doctype html><title>Preparing report card...</title><p style="font:16px Arial;padding:24px">Preparing report card...</p>');
    printWindow.document.close();
    setIsPrinting(true);
    try {
      const endpoint = kind === 'midterm' ? '/ReportCard/midterm' : kind === 'cumulative' ? '/ReportCard/cumulative' : '/ReportCard/single-term';
      const params = kind === 'cumulative'
        ? { studentId: student.userId, session }
        : { studentId: student.userId, session, term };
      const response = await axiosInstance.get(endpoint, { params });
      const report = response.data?.data ?? response.data?.Data ?? response.data;
      if (!report) throw new Error(response.data?.message || 'The report card could not be loaded.');
      printWindow.document.open();
      printWindow.document.write(makePrintHtml(report, student, kind, term));
      printWindow.document.close();
    } catch (error: any) {
      printWindow.close();
      showError(error?.response?.data?.message || error?.message || 'Could not prepare this report card.');
    } finally {
      setIsPrinting(false);
    }
  };

  return (
    <Modal
      isOpen={!!student}
      onClose={onClose}
      title="Print student report card"
      size="md"
      footer={(
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-md border border-gray-300 px-4 py-2 text-sm hover:bg-gray-50">Cancel</button>
          <button type="button" onClick={printReportCard} disabled={isPrinting || !session} className="inline-flex items-center justify-center gap-2 rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60">
            <Printer className="h-4 w-4" />{isPrinting ? 'Preparing...' : 'Print report card'}
          </button>
        </div>
      )}
    >
        <p className="mb-4 text-sm text-gray-600">Select the report card period for {student?.fullName}.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1 text-sm font-medium"><span>Report type</span>
            <select value={kind} onChange={(event) => setKind(event.target.value as ReportKind)} className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 font-normal">
              <option value="term">Term report</option><option value="midterm">Mid-term report</option><option value="cumulative">Cumulative report</option>
            </select>
          </label>
          <label className="space-y-1 text-sm font-medium"><span>Academic session</span>
            <select value={session} onChange={(event) => setSession(event.target.value)} className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 font-normal">
              <option value="">Select session</option>{availableSessions.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
          {kind !== 'cumulative' && <label className="space-y-1 text-sm font-medium sm:col-span-2"><span>Term</span>
            <select value={term} onChange={(event) => setTerm(Number(event.target.value))} className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 font-normal">
              <option value={1}>First Term</option><option value={2}>Second Term</option><option value={3}>Third Term</option>
            </select>
          </label>}
        </div>
    </Modal>
  );
}
