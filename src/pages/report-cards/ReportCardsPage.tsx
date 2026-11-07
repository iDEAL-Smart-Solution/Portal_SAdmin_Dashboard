import { useEffect, useMemo, useRef, useState } from 'react';
import { Users, CheckSquare, Square, LoaderCircle, Printer } from 'lucide-react';
import { useClassStore } from '../../stores/class-store';
import { useAcademicStore } from '../../stores/academic-store';
import type { GetManyStudentResponse } from '../../types/student';
import { convertTermToNumber } from '../../types/academic';
import axiosInstance from '../../lib/axios';
import { showError } from '../../lib/notifications';
import type { ReportKind } from '../../components/student/StudentReportCardPrintDialog';
import { makeStudentDashboardPrintDocument, mapReportForStudentPrint } from '../../lib/student-dashboard-report-print';

export default function ReportCardsPage() {
  const { classList, fetchClassList } = useClassStore();
  const { currentSession, fetchCurrentSession, getAllSessions } = useAcademicStore();
  const [students, setStudents] = useState<GetManyStudentResponse[]>([]);
  const [selectedClassId, setSelectedClassId] = useState('');
  const [sessions, setSessions] = useState<string[]>([]);
  const [session, setSession] = useState('');
  const [term, setTerm] = useState(1);
  const [kind, setKind] = useState<ReportKind>('term');
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [isLoadingStudents, setIsLoadingStudents] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);
  const [printProgress, setPrintProgress] = useState<{ current: number; total: number; studentName: string } | null>(null);
  const printInProgress = useRef(false);

  useEffect(() => {
    void fetchClassList();
    void fetchCurrentSession();
    void getAllSessions().then((result: any) => {
      const list = Array.isArray(result) ? result : Array.isArray(result?.data) ? result.data : [];
      const names = list.map((item: any) => item.Current_Session ?? item.current_Session ?? item.name ?? item.Name).filter(Boolean);
      setSessions(names);
    }).catch(() => setSessions([]));
  }, [fetchClassList, fetchCurrentSession, getAllSessions]);

  useEffect(() => {
    const activeSession = currentSession?.Current_Session;
    if (!activeSession) return;
    setSession((value) => value || activeSession);
    setSessions((values) => values.includes(activeSession) ? values : [activeSession, ...values]);
    setTerm(convertTermToNumber(currentSession.Current_Term));
  }, [currentSession]);

  useEffect(() => {
    const selectedClass = classList.find((classItem) => classItem.id === selectedClassId);
    if (!selectedClassId || !selectedClass) {
      setStudents([]);
      setSelectedStudentIds([]);
      return;
    }

    let active = true;
    setIsLoadingStudents(true);
    setStudents([]);
    setSelectedStudentIds([]);
    axiosInstance.get('/Student/get-students-with-class', { params: { className: selectedClass.name } })
      .then(({ data }) => {
        if (!active) return;
        const list = Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : [];
        setStudents(list.map((item: any) => ({
          ...item,
          id: item.id ?? item.Id,
          userId: item.userId ?? item.UserId,
          fullName: item.fullName ?? item.FullName ?? '',
          uin: item.uin ?? item.UIN ?? '',
          className: item.className ?? item.ClassName ?? selectedClass.name,
          profilePicture: item.profilePicture ?? item.ProfilePicture ?? item.profilePictureUrl ?? item.ProfilePictureUrl ?? null,
        })));
      })
      .catch((error) => {
        if (active) showError(error?.response?.data?.message || `Could not load students in ${selectedClass.name}.`);
      })
      .finally(() => { if (active) setIsLoadingStudents(false); });

    return () => { active = false; };
  }, [classList, selectedClassId]);

  const availableSessions = useMemo(() => [...new Set(sessions)], [sessions]);
  const allSelected = students.length > 0 && selectedStudentIds.length === students.length;

  const toggleStudent = (studentId: string) => {
    setSelectedStudentIds((previous) => previous.includes(studentId)
      ? previous.filter((id) => id !== studentId)
      : [...previous, studentId]);
  };

  const fetchReport = async (student: GetManyStudentResponse) => {
    if (!student.userId) throw new Error(`The student account ID is missing for ${student.fullName}. Refresh the student list after updating the API.`);
    const endpoint = kind === 'midterm' ? '/ReportCard/midterm' : kind === 'cumulative' ? '/ReportCard/cumulative' : '/ReportCard/single-term';
    const params = kind === 'cumulative'
      ? { studentId: student.userId, session }
      : { studentId: student.userId, term, session };
    const { data } = await axiosInstance.get(endpoint, { params });
    const report = mapReportForStudentPrint(data?.data ?? data?.Data ?? data, student);
    if (!report?.studentName) throw new Error(data?.message || `No report card was returned for ${student.fullName}.`);
    return report;
  };

  const printReports = async (queue: GetManyStudentResponse[]) => {
    if (printInProgress.current || queue.length === 0) return;
    if (!session) {
      showError('Select an academic session first.');
      return;
    }
    if (queue.some((student) => !student.userId)) {
      showError('The API student list is missing account IDs. Update/restart the API, then reload this page.');
      return;
    }

    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      showError('Allow pop-ups for this site to print report cards.');
      return;
    }
    printWindow.document.write('<!doctype html><title>Preparing report cards...</title><p style="font:16px Arial;padding:24px">Preparing report cards...</p>');
    printWindow.document.close();
    printInProgress.current = true;
    setIsPrinting(true);

    try {
      const reports: { report: any; student: GetManyStudentResponse }[] = [];
      for (let index = 0; index < queue.length; index += 1) {
        const student = queue[index];
        setPrintProgress({ current: index + 1, total: queue.length, studentName: student.fullName });
        reports.push({ report: await fetchReport(student), student });
      }

      const className = classList.find((item) => item.id === selectedClassId)?.name || 'Class';
      const title = `${className} ${kind} report cards - ${session}`;
      printWindow.document.open();
      printWindow.document.write(makeStudentDashboardPrintDocument(reports, kind, term, title, true));
      printWindow.document.close();
    } catch (error: any) {
      printWindow.close();
      showError(error?.response?.data?.message || error?.message || 'Could not prepare the report cards for printing.');
    } finally {
      printInProgress.current = false;
      setIsPrinting(false);
      setPrintProgress(null);
    }
  };
  const selectAll = () => setSelectedStudentIds(allSelected ? [] : students.map((student) => student.id));

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div>
        <h1 className="text-3xl font-bold text-gray-900">Report Cards</h1>
        <p className="mt-2 text-gray-600">Print a report card for one student, selected students, or an entire class using the student dashboard layout.</p>
      </div>

      <section className="rounded-lg border border-gray-200 bg-white p-5 shadow-sm">
        <div className="grid gap-4 md:grid-cols-4">
          <label className="space-y-1 text-sm font-medium text-gray-800"><span>Class</span>
            <select value={selectedClassId} onChange={(event) => setSelectedClassId(event.target.value)} className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 font-normal">
              <option value="">Select a class</option>{classList.map((classItem) => <option key={classItem.id} value={classItem.id}>{classItem.name}</option>)}
            </select>
          </label>
          <label className="space-y-1 text-sm font-medium text-gray-800"><span>Report type</span>
            <select value={kind} onChange={(event) => setKind(event.target.value as ReportKind)} className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 font-normal">
              <option value="term">Term report</option><option value="midterm">Mid-term report</option><option value="cumulative">Cumulative report</option>
            </select>
          </label>
          <label className="space-y-1 text-sm font-medium text-gray-800"><span>Academic session</span>
            <select value={session} onChange={(event) => setSession(event.target.value)} className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 font-normal">
              <option value="">Select a session</option>{availableSessions.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
          {kind !== 'cumulative' && <label className="space-y-1 text-sm font-medium text-gray-800"><span>Term</span>
            <select value={term} onChange={(event) => setTerm(Number(event.target.value))} className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 font-normal">
              <option value={1}>First Term</option><option value={2}>Second Term</option><option value={3}>Third Term</option>
            </select>
          </label>}
        </div>
        <p className="mt-4 rounded-md bg-blue-50 px-3 py-2 text-sm text-blue-800">
          Selected report cards will open together in one print job, with one student report card per page.
        </p>
      </section>

      <section className="overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-gray-200 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div><h2 className="font-semibold text-gray-900">{classList.find((item) => item.id === selectedClassId)?.name || 'Class roster'}</h2><p className="text-sm text-gray-500">{students.length} student{students.length === 1 ? '' : 's'}</p></div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={selectAll} disabled={!students.length || isPrinting} className="inline-flex items-center gap-2 rounded-md border border-gray-300 px-3 py-2 text-sm disabled:opacity-50">
              {allSelected ? <CheckSquare className="h-4 w-4" /> : <Square className="h-4 w-4" />}{allSelected ? 'Clear selection' : 'Select all'}
            </button>
            <button type="button" onClick={() => void printReports(students.filter((student) => selectedStudentIds.includes(student.id)))} disabled={!selectedStudentIds.length || isPrinting || !session} className="inline-flex items-center gap-2 rounded-md bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">
              <Printer className="h-4 w-4" />Print selected ({selectedStudentIds.length})
            </button>
            <button type="button" onClick={() => void printReports(students)} disabled={!students.length || isPrinting || !session} className="inline-flex items-center gap-2 rounded-md bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50">
              <Users className="h-4 w-4" />Print whole class
            </button>
          </div>
        </div>

        {isPrinting && printProgress && (
          <div className="flex items-center gap-3 border-b border-blue-100 bg-blue-50 px-4 py-3 text-sm text-blue-900">
            <LoaderCircle className="h-4 w-4 animate-spin" />{`Loading report ${printProgress.current} of ${printProgress.total}: ${printProgress.studentName}.`}</div>
        )}

        {!selectedClassId ? (
          <div className="p-12 text-center text-gray-500">Select a class to view its students.</div>
        ) : isLoadingStudents ? (
          <div className="p-12 text-center text-gray-500">Loading class roster…</div>
        ) : students.length === 0 ? (
          <div className="p-12 text-center text-gray-500">No students were found in this class.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50"><tr><th className="w-10 px-4 py-3"><span className="sr-only">Select</span></th><th className="px-4 py-3 text-left text-xs font-semibold uppercase text-gray-500">Student</th><th className="px-4 py-3 text-left text-xs font-semibold uppercase text-gray-500">UIN</th><th className="px-4 py-3 text-left text-xs font-semibold uppercase text-gray-500">Class</th><th className="px-4 py-3 text-right text-xs font-semibold uppercase text-gray-500">Action</th></tr></thead>
              <tbody className="divide-y divide-gray-200">
                {students.map((student) => (
                  <tr key={student.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3"><input type="checkbox" aria-label={`Select ${student.fullName}`} checked={selectedStudentIds.includes(student.id)} disabled={isPrinting} onChange={() => toggleStudent(student.id)} className="h-4 w-4 rounded border-gray-300 text-blue-600" /></td>
                    <td className="px-4 py-3 text-sm font-medium text-gray-900">{student.fullName}</td><td className="px-4 py-3 text-sm text-gray-600">{student.uin}</td><td className="px-4 py-3 text-sm text-gray-600">{student.className}</td>
                    <td className="px-4 py-3 text-right"><button type="button" onClick={() => void printReports([student])} disabled={isPrinting || !session} className="inline-flex items-center gap-2 rounded-md border border-gray-300 px-3 py-1.5 text-sm hover:bg-gray-50 disabled:opacity-50"><Printer className="h-4 w-4" />Print</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
