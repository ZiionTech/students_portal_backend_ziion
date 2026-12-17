const escapeHtml = (value = '') => String(value).replace(/[&<>"']/g, (character) => ({
	'&': '&amp;',
	'<': '&lt;',
	'>': '&gt;',
	'"': '&quot;',
	"'": '&#39;',
})[character]);

const dateLabel = (value) => value
	? new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium' }).format(new Date(value))
	: '—';

const table = (headers, rows, emptyMessage) => `
	<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;font-family:Arial,sans-serif;font-size:13px;color:#334155">
		<thead><tr>${headers.map((header) => `<th align="left" style="padding:10px 9px;background:#f3f6fb;border-bottom:1px solid #dfe6f0;color:#52627a;font-size:11px;text-transform:uppercase;letter-spacing:.04em">${escapeHtml(header)}</th>`).join('')}</tr></thead>
		<tbody>${rows.length ? rows.map((row) => `<tr>${row.map((cell) => `<td style="padding:10px 9px;border-bottom:1px solid #edf0f5;vertical-align:top">${escapeHtml(cell ?? '—')}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${headers.length}" style="padding:13px 9px;color:#7b8798;border-bottom:1px solid #edf0f5">${escapeHtml(emptyMessage)}</td></tr>`}</tbody>
	</table>`;

export default function createStudentReportEmail({ student, enrollments, attendance, assessmentAttendance, results }) {
	const attended = attendance.filter((record) => ['Present', 'Online', 'Late'].includes(record.status)).length;
	const percentage = attendance.length ? Math.round((attended / attendance.length) * 100) : 0;
	const enrollmentRows = enrollments.map((record) => [
		record.batch?.course?.name || '—',
		record.batch?.name || '—',
		record.status,
		dateLabel(record.enrolledAt),
		record.endedAt ? dateLabel(record.endedAt) : '—',
	]);
	const attendanceRows = attendance.map((record) => [
		dateLabel(record.date),
		record.batch?.name || '—',
		record.course?.name || '—',
		record.status,
		record.trainer?.name || '—',
	]);
	const assessmentAttendanceRows = assessmentAttendance.map((record) => [
		record.assessment?.title || 'Assessment',
		record.batch?.name || '—',
		dateLabel(record.assessment?.date || record.createdAt),
		record.status,
	]);
	const resultRows = results.map((record) => [
		record.assessment?.title || 'Assessment',
		record.batch?.name || '—',
		dateLabel(record.evaluatedAt),
		record.marksObtained === undefined ? '—' : `${record.marksObtained} / ${record.maximumMarks}`,
		record.percentage === undefined ? '—' : `${Math.round(record.percentage)}%`,
		record.status,
		record.remarks || '—',
	]);
	const subject = `Student progress report: ${student.name} (${student.studentId})`;
	const text = [
		`Student progress report for ${student.name} (${student.studentId})`,
		`Email: ${student.email || '—'} | Phone: ${student.phone || '—'} | Status: ${student.status}`,
		`Overall attendance: ${percentage}% (${attended} of ${attendance.length} sessions attended)`,
		'',
		'Enrollment history:',
		...enrollmentRows.map((row) => row.join(' | ')),
		'',
		'Class attendance:',
		...attendanceRows.map((row) => row.join(' | ')),
		'',
		'Assessment attendance:',
		...assessmentAttendanceRows.map((row) => row.join(' | ')),
		'',
		'Assessment results:',
		...resultRows.map((row) => row.join(' | ')),
	].join('\n');
	const section = (title, headers, rows, emptyMessage) => `
		<tr><td style="padding:24px 30px 10px;font-family:Arial,sans-serif;font-size:16px;font-weight:bold;color:#1e2e49">${title}</td></tr>
		<tr><td style="padding:0 30px">${table(headers, rows, emptyMessage)}</td></tr>`;
	const html = `<!doctype html><html><body style="margin:0;padding:24px 10px;background:#f2f5fa">
		<table role="presentation" align="center" width="720" cellpadding="0" cellspacing="0" style="width:100%;max-width:720px;margin:0 auto;background:#fff;border:1px solid #e3e9f2;border-radius:12px;overflow:hidden">
			<tr><td style="padding:24px 30px;background:#171717;color:#fff;font-family:Arial,sans-serif;border-bottom:4px solid #f5a000"><div style="font-size:11px;letter-spacing:.12em;font-weight:bold;color:#f5a000">ZIION TECHNOLOGY</div><div style="font-size:23px;font-weight:bold;margin-top:8px">Student progress report</div></td></tr>
			<tr><td style="padding:24px 30px 16px;font-family:Arial,sans-serif;color:#334155;font-size:14px;line-height:1.6">Hello ${escapeHtml(student.name)},<br/>Here is your student profile summary and academic history.</td></tr>
			<tr><td style="padding:0 30px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f7f9fc;border:1px solid #e8edf5;border-radius:8px;font-family:Arial,sans-serif;font-size:13px"><tr><td style="padding:14px"><b style="color:#243650">Student ID</b><br/>${escapeHtml(student.studentId || '—')}</td><td style="padding:14px"><b style="color:#243650">Status</b><br/>${escapeHtml(student.status || '—')}</td><td style="padding:14px"><b style="color:#243650">Enrollment date</b><br/>${dateLabel(student.enrollmentDate)}</td></tr><tr><td colspan="3" style="padding:0 14px 14px;color:#5c6b80">${escapeHtml(student.email || '—')} &nbsp; · &nbsp; ${escapeHtml(student.phone || '—')}</td></tr></table></td></tr>
			<tr><td style="padding:24px 30px 8px;font-family:Arial,sans-serif;font-size:16px;font-weight:bold;color:#1e2e49">Overall attendance</td></tr>
			<tr><td style="padding:0 30px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fff7e8;border:1px solid #f5dfb5;border-radius:8px"><tr><td style="padding:16px 18px;font-family:Arial,sans-serif;color:#6d511e;font-size:13px">Attendance rate</td><td align="right" style="padding:12px 18px;font-family:Arial,sans-serif;font-size:26px;font-weight:bold;color:#d88700">${percentage}%</td></tr><tr><td colspan="2" style="padding:0 18px 15px;font-family:Arial,sans-serif;color:#806c48;font-size:12px">${attended} of ${attendance.length} class sessions attended</td></tr></table></td></tr>
			${section('Enrollment history', ['Course', 'Batch', 'Status', 'Enrolled', 'Ended'], enrollmentRows, 'No enrollment records.')}
			${section('Class attendance history', ['Date', 'Batch', 'Course', 'Status', 'Trainer'], attendanceRows, 'No class attendance records.')}
			${section('Assessment attendance', ['Assessment', 'Batch', 'Date', 'Status'], assessmentAttendanceRows, 'No assessment attendance records.')}
			${section('Assessment results', ['Assessment', 'Batch', 'Date', 'Marks', 'Score', 'Result', 'Remarks'], resultRows, 'No assessment results.')}
			<tr><td style="padding:28px 30px 22px;font-family:Arial,sans-serif;font-size:11px;line-height:1.6;color:#8995a7">This report was sent by Ziion Technology student services. Please contact your company administrator if you have questions about these records.</td></tr>
		</table></body></html>`;
	return { subject, text, html };
}
