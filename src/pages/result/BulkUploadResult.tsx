import React, { useEffect, useState } from 'react';
import { useResultStore, CreateResultRequest } from '../../stores/result-store';
import { useClassStore } from '../../stores/class-store';
import { showError, showSuccess, showWarning } from '../../lib/notifications';
import { useScoreShare } from '../../hooks/useScoreShare';
import { calculateScores, emptyScores, maximaPayload } from '../../lib/result-scores';

interface BulkUploadResultProps {
  onBack: () => void;
  onSuccess: () => void;
}

const BulkUploadResult: React.FC<BulkUploadResultProps> = ({ onBack, onSuccess }) => {
  const { scoreShare, error: scoreShareError } = useScoreShare();
  const {
    studentsForResult,
    subjects,
    currentSession,
    fetchStudentsByClass,
    fetchStudentsBySubject,
    fetchSubjects,
    fetchCurrentSession,
    createResult,
    uploadResultsExcel,
    downloadResultsExcelTemplate,
    clearStudents,
    isLoading,
    error,
  } = useResultStore();

  const { classList, fetchClassList } = useClassStore();

  const [searchMode, setSearchMode] = useState<'class' | 'subject'>('class');
  const [selectedClass, setSelectedClass] = useState('');
  const [selectedSubject, setSelectedSubject] = useState('');
  const [selectedTerm, setSelectedTerm] = useState<number>(1);
  const [uploadProgress, setUploadProgress] = useState<{ current: number; total: number } | null>(null);
  const [excelFile, setExcelFile] = useState<File | null>(null);
  const [overwriteExisting, setOverwriteExisting] = useState(false);
  const [templateDownloading, setTemplateDownloading] = useState(false);
  const [importSummary, setImportSummary] = useState<{ totalRows: number; successCount: number; failCount: number; errors: Array<{ rowNumber: number; studentUin: string; error: string }> } | null>(null);
  const [maximums, setMaximums] = useState(emptyScores);
  const [touchedStudents, setTouchedStudents] = useState<Set<string>>(new Set());

  // Bulk scores state
  const [bulkScores, setBulkScores] = useState<Record<string, {
    firstCA: number;
    secondCA: number;
    thirdCA: number;
    exam: number;
  }>>({});

  useEffect(() => {
    fetchSubjects();
    fetchClassList();
    fetchCurrentSession();
    return () => clearStudents();
  }, [fetchSubjects, fetchClassList, fetchCurrentSession, clearStudents]);

  useEffect(() => {
    if (error) {
      showError(error);
    }
  }, [error]);

  // Initialize bulk scores when students load
  useEffect(() => {
    if (studentsForResult.length > 0) {
      const initialScores: Record<string, { firstCA: number; secondCA: number; thirdCA: number; exam: number }> = {};
      studentsForResult.forEach(student => {
        if (!bulkScores[student.id]) {
          initialScores[student.id] = { firstCA: 0, secondCA: 0, thirdCA: 0, exam: 0 };
        }
      });
      setBulkScores(prev => ({ ...prev, ...initialScores }));
    }
  }, [studentsForResult]);

  const handleLoadStudents = () => {
    if (searchMode === 'class' && selectedClass) {
      const classObj = classList.find(c => c.id === selectedClass);
      if (classObj) {
        fetchStudentsByClass(classObj.name);
      }
    } else if (searchMode === 'subject' && selectedSubject) {
      fetchStudentsBySubject(selectedSubject);
    }
  };

  const updateScore = (studentId: string, field: 'firstCA' | 'secondCA' | 'thirdCA' | 'exam', value: number) => {
    setTouchedStudents(previous => new Set(previous).add(studentId));
    setBulkScores(prev => ({
      ...prev,
      [studentId]: {
        ...prev[studentId],
        [field]: value,
      }
    }));
  };

  const calculateTotal = (scores: { firstCA: number; secondCA: number; thirdCA: number; exam: number }) => {
    return calculateScores({ ...maximums, ...scores }, scoreShare);
  };

  const getGrade = (score: number) => {
    if (score >= 70) return 'A';
    if (score >= 60) return 'B';
    if (score >= 50) return 'C';
    if (score >= 45) return 'D';
    if (score >= 40) return 'E';
    return 'F';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!selectedSubject || !currentSession) {
      showError('Please select a subject');
      return;
    }

    const subject = subjects.find(s => s.id === selectedSubject);
    if (!subject) {
      showError('Invalid subject selection');
      return;
    }

    // A deliberately entered zero is a valid score.
    const studentsToUpload = studentsForResult.filter(student => {
      const scores = bulkScores[student.id];
      return scores && touchedStudents.has(student.id);
    });

    if (studentsToUpload.length === 0) {
      showError('No scores to upload. Please enter scores for at least one student.');
      return;
    }
    const invalidStudent = studentsToUpload.find(student => !calculateTotal(bulkScores[student.id]));
    if (invalidStudent) {
      showError(`Check scores and assessment maxima for ${invalidStudent.fullName}.`);
      return;
    }

    setUploadProgress({ current: 0, total: studentsToUpload.length });

    let successCount = 0;
    let failCount = 0;

    for (let i = 0; i < studentsToUpload.length; i++) {
      const student = studentsToUpload[i];
      const scores = bulkScores[student.id];

      const data: CreateResultRequest = {
        studentId: student.id,
        studentUin: student.uin,
        subjectId: subject.id,
        first_CA_Score: scores.firstCA,
        second_CA_Score: scores.secondCA,
        third_CA_Score: scores.thirdCA,
        exam_Score: scores.exam,
        ...maximaPayload(maximums),
        term: selectedTerm,
        session: currentSession.name,
      };

      try {
        await createResult(data);
        successCount++;
      } catch {
        failCount++;
      }

      setUploadProgress({ current: i + 1, total: studentsToUpload.length });
    }

    setUploadProgress(null);

    if (successCount > 0) {
      showSuccess(`Successfully uploaded ${successCount} results${failCount > 0 ? `, ${failCount} failed` : ''}`);
      setBulkScores({});
      setTouchedStudents(new Set());
      
      setTimeout(() => {
        onSuccess();
      }, 2000);
    } else {
      showError('Failed to upload all results');
    }
  };

  const clearAllScores = () => {
    setTouchedStudents(new Set());
    const clearedScores: Record<string, { firstCA: number; secondCA: number; thirdCA: number; exam: number }> = {};
    studentsForResult.forEach(student => {
      clearedScores[student.id] = { firstCA: 0, secondCA: 0, thirdCA: 0, exam: 0 };
    });
    setBulkScores(clearedScores);
  };

  const handleDownloadTemplate = async () => {
    try {
      setTemplateDownloading(true);
      const blob = await downloadResultsExcelTemplate();
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'results-upload-template.xlsx';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      showSuccess('Template downloaded successfully');
    } catch (err: any) {
      showError(err.message || 'Failed to download template');
    } finally {
      setTemplateDownloading(false);
    }
  };

  const handleExcelUpload = async () => {
    if (!excelFile) return showError('Please select an Excel file');
    if (!selectedSubject) return showError('Please select a subject');
    if (!currentSession?.name) return showError('Current academic session is not available');

    const formData = new FormData();
    formData.append('file', excelFile);
    formData.append('subjectId', selectedSubject);
    formData.append('term', selectedTerm.toString());
    formData.append('session', currentSession.name);
    formData.append('overwriteExisting', overwriteExisting ? 'true' : 'false');

    try {
      const response = await uploadResultsExcel(formData);
      const payload = response?.data ?? response;
      const summary = {
        totalRows: Number(payload.totalRows ?? payload.TotalRows ?? 0),
        successCount: Number(payload.successCount ?? payload.SuccessCount ?? 0),
        failCount: Number(payload.failCount ?? payload.FailCount ?? 0),
        errors: payload.errors ?? payload.Errors ?? [],
      };
      setImportSummary(summary);
      if (summary.successCount > 0) {
        showSuccess(`Imported ${summary.successCount} result${summary.successCount === 1 ? '' : 's'}`);
      }
      if (summary.failCount > 0) showWarning(`${summary.failCount} row${summary.failCount === 1 ? '' : 's'} failed. Review the row details below.`);
      if (summary.successCount === 0 && summary.failCount === 0) showWarning('The file did not contain any result rows.');
    } catch (err: any) {
      showError(err.message || 'Failed to upload Excel results');
    }
  };

  return (
    <div className="p-6">
      {/* Header */}
      <div className="mb-6">
        <button
          onClick={onBack}
          className="flex items-center text-gray-600 hover:text-gray-900 mb-4"
        >
          <svg className="w-5 h-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
          Back to Results
        </button>
        <h1 className="text-2xl font-bold text-gray-900">Bulk Upload Results</h1>
        <p className="mt-1 text-sm text-gray-600" role={scoreShareError ? 'alert' : undefined}>
          {scoreShareError || (scoreShare ? `School score settings: CA ${scoreShare.caShare}, exam ${scoreShare.examShare}.` : 'Loading school score settings...')}
        </p>
        <p className="text-sm text-gray-500 mt-1">
          Enter results for multiple students at once
        </p>
      </div>

      <section className="mb-6 rounded-lg border border-blue-200 bg-blue-50 p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">Import Results from Excel</h2>
            <p className="mt-1 text-sm text-gray-600">Use the latest template to enter each raw score and its maximum. Leave unused tests at zero.</p>
          </div>
          <button type="button" onClick={handleDownloadTemplate} disabled={templateDownloading} className="shrink-0 rounded-lg border border-blue-300 bg-white px-4 py-2 text-sm font-medium text-blue-700 hover:bg-blue-100 disabled:opacity-50">
            {templateDownloading ? 'Downloading...' : 'Download Excel Template'}
          </button>
        </div>
        <div className="mt-5 grid gap-4 md:grid-cols-[1fr_auto] md:items-end">
          <div>
            <label htmlFor="result-excel-file" className="mb-1 block text-sm font-medium text-gray-700">Excel file (.xlsx)</label>
            <input id="result-excel-file" type="file" accept=".xlsx" onChange={(event) => { setExcelFile(event.target.files?.[0] ?? null); setImportSummary(null); }} className="block w-full rounded-lg border border-gray-300 bg-white p-2 text-sm" />
            {excelFile && <p className="mt-1 text-xs text-gray-600">{excelFile.name} ({(excelFile.size / 1024).toFixed(1)} KB)</p>}
          </div>
          <button type="button" onClick={handleExcelUpload} disabled={!excelFile || isLoading} className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50">
            {isLoading ? 'Uploading...' : 'Upload Results'}
          </button>
        </div>
        <label className="mt-4 inline-flex items-center gap-2 text-sm text-gray-700">
          <input type="checkbox" checked={overwriteExisting} onChange={(event) => setOverwriteExisting(event.target.checked)} className="rounded border-gray-300" />
          Overwrite existing results (approved results cannot be changed)
        </label>
        {importSummary && <div className="mt-4 rounded-lg border border-gray-200 bg-white p-4">
          <p className="text-sm font-medium text-gray-900">Processed {importSummary.totalRows} rows: {importSummary.successCount} imported, {importSummary.failCount} failed.</p>
          {importSummary.errors.length > 0 && <div className="mt-3 max-h-48 overflow-auto"><table className="min-w-full text-left text-xs"><thead><tr className="border-b text-gray-500"><th className="py-2 pr-3">Row</th><th className="py-2 pr-3">Student UIN</th><th className="py-2">Issue</th></tr></thead><tbody>{importSummary.errors.map((item, index) => <tr key={`${item.rowNumber}-${index}`} className="border-b last:border-0"><td className="py-2 pr-3">{item.rowNumber}</td><td className="py-2 pr-3">{item.studentUin}</td><td className="py-2">{item.error}</td></tr>)}</tbody></table></div>}
        </div>}
      </section>

      {/* Upload Progress */}
      {uploadProgress && (
        <div className="mb-6 bg-blue-50 border border-blue-200 rounded-lg p-4">
          <div className="flex items-center">
            <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-blue-600 mr-3"></div>
            <p className="text-sm text-blue-700">
              Uploading... {uploadProgress.current} of {uploadProgress.total}
            </p>
          </div>
          <div className="mt-2 w-full bg-blue-200 rounded-full h-2">
            <div
              className="bg-blue-600 h-2 rounded-full transition-all duration-300"
              style={{ width: `${(uploadProgress.current / uploadProgress.total) * 100}%` }}
            ></div>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Selection Options */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <h2 className="text-lg font-medium text-gray-900 mb-4">Load Students</h2>
          
          <div className="flex gap-4 mb-4">
            <button
              type="button"
              onClick={() => { setSearchMode('class'); clearStudents(); setBulkScores({}); }}
              className={`px-4 py-2 rounded-lg text-sm font-medium ${
                searchMode === 'class'
                  ? 'bg-primary-100 text-primary-700 border-2 border-primary-500'
                  : 'bg-gray-100 text-gray-700 border border-gray-300'
              }`}
            >
              By Class
            </button>
            <button
              type="button"
              onClick={() => { setSearchMode('subject'); clearStudents(); setBulkScores({}); }}
              className={`px-4 py-2 rounded-lg text-sm font-medium ${
                searchMode === 'subject'
                  ? 'bg-primary-100 text-primary-700 border-2 border-primary-500'
                  : 'bg-gray-100 text-gray-700 border border-gray-300'
              }`}
            >
              By Subject
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            {searchMode === 'class' && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Select Class</label>
                <select
                  value={selectedClass}
                  onChange={(e) => setSelectedClass(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
                >
                  <option value="">Choose a class</option>
                  {classList.map(cls => (
                    <option key={cls.id} value={cls.id}>{cls.name}</option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Subject *</label>
              <select
                value={selectedSubject}
                onChange={(e) => setSelectedSubject(e.target.value)}
                required
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
              >
                <option value="">Select subject</option>
                {subjects.map(subject => (
                  <option key={subject.id} value={subject.id}>{subject.code} - {subject.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Term *</label>
              <select
                value={selectedTerm}
                onChange={(e) => setSelectedTerm(parseInt(e.target.value))}
                required
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
              >
                <option value={1}>First Term</option>
                <option value={2}>Second Term</option>
                <option value={3}>Third Term</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Session</label>
              <div className="px-3 py-2 bg-gray-100 border border-gray-300 rounded-lg text-gray-700">
                {currentSession?.name || 'Loading...'}
              </div>
            </div>
          </div>

          <div className="mt-4">
            <button
              type="button"
              onClick={handleLoadStudents}
              disabled={isLoading || (searchMode === 'class' ? !selectedClass : !selectedSubject)}
              className="px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50"
            >
              {isLoading ? 'Loading...' : 'Load Students'}
            </button>
          </div>
        </div>

        {/* Bulk Score Entry Table */}
        {studentsForResult.length > 0 && (
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-200 flex justify-between items-center">
              <div>
                <h2 className="text-lg font-medium text-gray-900">Enter Scores</h2>
                <p className="text-sm text-gray-500">{studentsForResult.length} students loaded</p>
              </div>
              <button
                type="button"
                onClick={clearAllScores}
                className="text-sm text-gray-600 hover:text-gray-900"
              >
                Clear All Scores
              </button>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
              {([
                ['1st test maximum', 'firstMaximum'], ['2nd test maximum', 'secondMaximum'],
                ['3rd test maximum', 'thirdMaximum'], ['Exam maximum', 'examMaximum'],
              ] as const).map(([label, key]) => <label key={key} className="text-sm text-gray-700">{label}
                <input type="number" min="0" step="any" value={maximums[key]} onChange={e => setMaximums({ ...maximums, [key]: Number(e.target.value) })} className="mt-1 w-full rounded border p-2" />
              </label>)}
            </div>
            <p className="mb-3 text-sm text-gray-600">These maxima apply to every student in this upload. Leave unused tests at 0.</p>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Student ID
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Name
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">
                      1st test
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">
                      2nd test
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">
                      3rd test
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Exam
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Test contribution
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Exam contribution
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Total
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Grade
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200">
                  {studentsForResult.map(student => {
                    const scores = bulkScores[student.id] || { firstCA: 0, secondCA: 0, thirdCA: 0, exam: 0 };
                    const calculation = calculateTotal(scores);
                    const total = calculation?.total;
                    const grade = total == null ? '—' : getGrade(total);

                    return (
                      <tr key={student.id} className="hover:bg-gray-50">
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className="font-mono text-sm text-gray-900">{student.uin}</span>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className="text-sm font-medium text-gray-900">{student.fullName}</span>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={scores.firstCA}
                            onChange={(e) => updateScore(student.id, 'firstCA', Number(e.target.value))}
                            className="w-16 px-2 py-1 text-center border border-gray-300 rounded focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
                          />
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={scores.secondCA}
                            onChange={(e) => updateScore(student.id, 'secondCA', Number(e.target.value))}
                            className="w-16 px-2 py-1 text-center border border-gray-300 rounded focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
                          />
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={scores.thirdCA}
                            onChange={(e) => updateScore(student.id, 'thirdCA', Number(e.target.value))}
                            className="w-16 px-2 py-1 text-center border border-gray-300 rounded focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
                          />
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={scores.exam}
                            onChange={(e) => updateScore(student.id, 'exam', Number(e.target.value))}
                            className="w-16 px-2 py-1 text-center border border-gray-300 rounded focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
                          />
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-center">{calculation?.ca.toFixed(2) ?? '—'} / {scoreShare?.caShare ?? '—'}</td>
                        <td className="px-4 py-3 whitespace-nowrap text-center">{calculation?.exam.toFixed(2) ?? '—'} / {scoreShare?.examShare ?? '—'}</td>
                        <td className="px-4 py-3 whitespace-nowrap text-center">
                          <span className="text-sm font-semibold text-gray-900">{total ?? '—'}</span>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-center">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${
                            grade === 'A' ? 'bg-green-100 text-green-800' :
                            grade === 'B' ? 'bg-blue-100 text-blue-800' :
                            grade === 'C' ? 'bg-yellow-100 text-yellow-800' :
                            grade === 'D' ? 'bg-orange-100 text-orange-800' :
                            grade === 'E' ? 'bg-red-100 text-red-800' :
                            'bg-gray-100 text-gray-800'
                          }`}>
                            {grade}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Actions */}
        {studentsForResult.length > 0 && (
          <div className="flex justify-end gap-4">
            <button
              type="button"
              onClick={onBack}
              className="px-6 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isLoading || !selectedSubject || uploadProgress !== null}
              className="px-6 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isLoading ? 'Processing...' : 'Upload All Results'}
            </button>
          </div>
        )}
      </form>
    </div>
  );
};

export default BulkUploadResult;
