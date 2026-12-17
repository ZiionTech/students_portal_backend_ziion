const escapeHtml = (value = '') => String(value).replace(/[&<>"']/g, (character) => ({
	'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character]);

export default function createStudentEnrollmentEmail({ student, batch, course, temporaryPassword }) {
	const loginUrl = `${String(process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/$/, '')}/login`;
	const passwordText = temporaryPassword || 'Use your existing student portal password.';
	const subject = `Student portal access: ${student.name} (${student.studentId})`;
	const text = [
		`Hello ${student.name},`,
		`You have been enrolled in ${batch.name}${course?.name ? ` (${course.name})` : ''} at Ziion Technology.`,
		`Student ID: ${student.studentId}`,
		`Login email: ${student.email}`,
		`Password: ${passwordText}`,
		temporaryPassword ? 'Please sign in and change your temporary password.' : 'Your existing password has not been changed.',
		`Student portal: ${loginUrl}`,
	].join('\n');
	const html = `<!doctype html><html><body style="margin:0;padding:24px 10px;background:#f2f5fa;font-family:Arial,sans-serif;color:#334155">
		<table role="presentation" align="center" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#fff;border:1px solid #e3e9f2;border-radius:12px;overflow:hidden">
			<tr><td style="padding:24px 30px;background:#171717;border-bottom:4px solid #f5a000;color:#fff"><div style="font-size:12px;letter-spacing:.12em;font-weight:bold;color:#f5a000">ZIION TECHNOLOGY</div><div style="font-size:22px;font-weight:bold;margin-top:8px">Your student portal is ready</div></td></tr>
			<tr><td style="padding:24px 30px 12px;font-size:14px;line-height:1.6">Hello ${escapeHtml(student.name)},<br/>You have been enrolled in <b>${escapeHtml(batch.name)}</b>${course?.name ? ` for ${escapeHtml(course.name)}` : ''}. Use these details to access your student portal.</td></tr>
			<tr><td style="padding:8px 30px 22px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f7f9fc;border:1px solid #e8edf5;border-radius:8px;font-size:13px"><tr><td style="padding:12px 15px;color:#68768b">Student ID</td><td style="padding:12px 15px;text-align:right;font-weight:bold;color:#243650">${escapeHtml(student.studentId)}</td></tr><tr><td style="padding:12px 15px;border-top:1px solid #e8edf5;color:#68768b">Login email</td><td style="padding:12px 15px;border-top:1px solid #e8edf5;text-align:right;font-weight:bold;color:#243650">${escapeHtml(student.email)}</td></tr><tr><td style="padding:12px 15px;border-top:1px solid #e8edf5;color:#68768b">Password</td><td style="padding:12px 15px;border-top:1px solid #e8edf5;text-align:right;font-weight:bold;color:#243650">${escapeHtml(passwordText)}</td></tr></table></td></tr>
			${temporaryPassword ? '<tr><td style="padding:0 30px 18px;color:#8a5c0b;font-size:12px">This is a temporary password. Change it after signing in.</td></tr>' : '<tr><td style="padding:0 30px 18px;color:#68768b;font-size:12px">Your existing password has not been changed.</td></tr>'}
			<tr><td align="center" style="padding:0 30px 26px"><a href="${escapeHtml(loginUrl)}" style="display:inline-block;padding:12px 20px;border-radius:7px;background:#f5a000;color:#171717;text-decoration:none;font-size:13px;font-weight:bold">Open student portal</a></td></tr>
			<tr><td style="padding:18px 30px;background:#fafbfd;border-top:1px solid #edf0f5;color:#8995a7;font-size:11px;line-height:1.6">If you need help signing in, please contact your company administrator.</td></tr>
		</table></body></html>`;
	return { subject, text, html };
}
