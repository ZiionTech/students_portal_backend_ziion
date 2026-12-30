import { Router } from 'express';
import { allowRoles } from '../middleware/auth.js';
import upload, { uploadDir } from '../middleware/upload.js';
import Batch from '../models/Batch.js';
import BatchEnrollment from '../models/BatchEnrollment.js';
import Assessment from '../models/Assessment.js';
import path from 'node:path';
import { access } from 'node:fs/promises';
import * as c from '../controllers/operationsController.js';
const router = Router();
const managers = allowRoles('superadmin', 'admin');
const safe = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
router.get('/dashboard', safe(c.dashboard));
router.use((req, res, next) => req.user.role === 'student' && !(req.method === 'GET' && /^\/assessments\/[^/]+\/file$/.test(req.path))
	? res.status(403).json({ message: 'Student accounts can only access their own portal.' })
	: next());
router.get('/settings/attendance', safe(c.getSettings));
router.put('/settings/attendance', allowRoles('superadmin'), safe(c.updateSettings));
router.get('/users', allowRoles('superadmin', 'admin'), safe(c.users));
router.post('/users', allowRoles('superadmin'), safe(c.saveUser));
router.put('/users/:id', allowRoles('superadmin'), safe(c.saveUser));
router.get('/students', safe(c.students));
router.post('/students', managers, safe(c.saveStudent));
router.post('/students/import', managers, safe(c.importStudents));
router.put('/students/:id', managers, safe(c.saveStudent));
router.delete('/students/:id/permanent', managers, safe(c.deleteStudent));
router.delete('/students/:id', managers, safe(c.archiveStudent));
router.get('/students/:id/profile', safe(c.studentProfile));
router.post('/students/:id/notes', allowRoles('superadmin', 'admin', 'trainer'), safe(c.addStudentNote));
router.patch('/student-notes/:noteId', allowRoles('superadmin', 'admin', 'trainer'), safe(c.updateStudentNote));
router.post('/students/:id/email-report', allowRoles('superadmin', 'admin', 'trainer'), safe(c.emailStudentReport));
router.get('/data-backup/students', allowRoles('superadmin'), safe(c.studentDataBackup));
router.get('/certificates', managers, safe(c.certificates));
router.post('/certificates', managers, safe(c.issueCertificate));
router.get('/courses', safe(c.courses));
router.post('/courses', managers, safe(c.saveCourse));
router.put('/courses/:id', managers, safe(c.saveCourse));
router.delete('/courses/:id', managers, safe(c.archiveCourse));
router.get('/batches', safe(c.batches));
router.get('/batches/:id/details', safe(c.batchDetails));
router.post('/batches', managers, safe(c.saveBatch));
router.put('/batches/:id', managers, safe(c.saveBatch));
router.delete('/batches/:id', managers, safe(c.archiveBatch));
router.get('/enrollments', safe(c.enrollmentList));
router.post('/enrollments', managers, safe(c.enroll));
router.post('/enrollments/:id/transfer', managers, safe(c.transfer));
router.post('/enrollments/:id/remove', managers, safe(c.removeEnrollment));
router.get('/attendance', safe(c.attendanceList));
router.get('/class-sessions', safe(c.classSessions));
router.post('/attendance', allowRoles('trainer'), safe(c.saveAttendance));
router.get('/attendance-corrections', safe(c.corrections));
router.post('/attendance-corrections', allowRoles('trainer'), safe(c.correctionRequest));
router.post('/attendance-corrections/:id/review', managers, safe(c.reviewCorrection));
router.get('/attendance-backdate-requests', safe(c.attendanceBackdateRequests));
router.post('/attendance-backdate-requests', allowRoles('trainer'), safe(c.createAttendanceBackdateRequest));
router.put('/attendance-backdate-requests/:id/review', managers, safe(c.reviewAttendanceBackdateRequest));
router.get('/assessments', safe(c.assessments));
router.post('/assessments', allowRoles('trainer', 'superadmin'), upload.single('file'), safe(c.saveAssessment));
router.put('/assessments/:id', allowRoles('trainer', 'superadmin'), upload.single('file'), safe(c.saveAssessment));
router.get(
	'/assessments/:id/file',
	safe(async (req, res) => {
		const a = await Assessment.findById(req.params.id).select('+file.data');
		if (!a?.file) return res.status(404).json({ message: 'File not found.' });
		if (req.user.role === 'trainer' && !(await Batch.exists({ _id: a.batch, trainers: req.user._id })))
			return res.status(403).json({ message: 'You cannot access this file.' });
		if (req.user.role === 'student' && (!req.user.student || !(await BatchEnrollment.exists({ student: req.user.student, batch: a.batch, status: { $in: ['Active', 'Completed'] } }))))
			return res.status(403).json({ message: 'You are not enrolled in this assessment batch.' });
		if (a.file.data) {
			res.attachment(a.file.originalName || 'assessment-file');
			res.type(a.file.mimetype || 'application/octet-stream');
			return res.send(a.file.data);
		}
		const localPath = path.join(uploadDir, a.file.filename || '');
		try {
			await access(localPath);
			return res.download(localPath, a.file.originalName);
		} catch {
			return res.status(404).json({ message: 'This uploaded file is missing from server storage. Please upload the assessment file again.' });
		}
	})
);
router.get('/assessments/:id/attendance', safe(c.assessmentAttendance));
router.put('/assessments/:id/attendance', allowRoles('trainer', 'superadmin', 'admin'), safe(c.assessmentAttendance));
router.get('/assessment-results', safe(c.results));
router.put('/assessment-results', allowRoles('trainer', 'superadmin', 'admin'), safe(c.results));
router.get('/reports', safe(c.reports));
router.get('/reports/summary', safe(c.reportSummary));
router.get('/activity-logs', allowRoles('superadmin', 'admin'), safe(c.activityLogs));
export default router;
