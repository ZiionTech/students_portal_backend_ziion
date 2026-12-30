import Course from '../models/Course.js';
import Student from '../models/Student.js';
import Batch from '../models/Batch.js';
import BatchEnrollment from '../models/BatchEnrollment.js';
import Attendance from '../models/Attendance.js';
import AttendanceCorrection from '../models/AttendanceCorrection.js';
import Assessment from '../models/Assessment.js';
import AssessmentAttendance from '../models/AssessmentAttendance.js';
import AssessmentResult from '../models/AssessmentResult.js';
import ActivityLog from '../models/ActivityLog.js';
import User from '../models/User.js';
import bcrypt from 'bcryptjs';
import logActivity from '../utils/activity.js';
import SystemSettings from '../models/SystemSettings.js';
import mongoose from 'mongoose';
import AttendanceBackdateRequest from '../models/AttendanceBackdateRequest.js';
import generateId from '../utils/generateId.js';
import ClassSession from '../models/ClassSession.js';
import path from 'node:path';
import NotificationLog from '../models/NotificationLog.js';
import StudentNote from '../models/StudentNote.js';
import Certificate from '../models/Certificate.js';
import Counter from '../models/Counter.js';
import { mailIsConfigured, sendEmail } from '../utils/mailer.js';
import createStudentReportEmail from '../utils/studentReportEmail.js';
import createStudentEnrollmentEmail from '../utils/studentEnrollmentEmail.js';
import { randomBytes } from 'node:crypto';

const fail = (res, error) =>
	res.status(error.code === 11000 ? 409 : 400).json({
		message:
			error.code === 11000
				? 'A record with these details already exists.'
				: error.message || 'Request could not be completed.',
	});
const id = (x) => String(x?._id || x);
const companyDateKey = (value) => {
	const parts = new Intl.DateTimeFormat('en-CA', {
		timeZone: 'Asia/Kolkata',
		year: 'numeric',
		month: '2-digit',
		day: '2-digit',
	}).formatToParts(new Date(value));
	const part = (type) => parts.find((item) => item.type === type)?.value;
	return `${part('year')}-${part('month')}-${part('day')}`;
};
const shiftDateKey = (value, days) => {
	const date = new Date(`${value}T00:00:00.000Z`);
	date.setUTCDate(date.getUTCDate() + days);
	return date.toISOString().slice(0, 10);
};
async function sendList(req, res, Model, filter, sort, populate) {
	let query = Model.find(filter).sort(sort);
	if (populate) query = query.populate(populate);
	if (!req.query.page) return res.json(await query.limit(Math.min(Number(req.query.limit) || 1000, 1000)));
	const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
	const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 25));
	const [items, total] = await Promise.all([
		query.skip((page - 1) * limit).limit(limit),
		Model.countDocuments(filter),
	]);
	res.json({ items, total, page, limit, pages: Math.ceil(total / limit) });
}
async function assigned(req, batchId) {
	const b = await Batch.findById(batchId);
	return !!b && (req.user.role !== 'trainer' || b.trainers.some((t) => id(t) === id(req.user)));
}
export async function courses(req, res) {
	try {
		const filter = { archived: false };
		if (req.query.search)
			filter.$or = [{ name: new RegExp(req.query.search, 'i') }, { code: new RegExp(req.query.search, 'i') }];
		if (req.query.status) filter.status = req.query.status;
		await sendList(req, res, Course, filter, { createdAt: -1 });
	} catch (e) {
		fail(res, e);
	}
}
export async function saveCourse(req, res) {
	try {
		const courseData = { ...req.body };
		delete courseData.code;
		const doc = req.params.id
			? await Course.findOneAndUpdate({ _id: req.params.id, archived: false }, courseData, {
					new: true,
					runValidators: true,
				})
			: await Course.create(courseData);
		if (!doc) return res.status(404).json({ message: 'Course not found.' });
		await logActivity(
			req,
			req.params.id ? 'course.updated' : 'course.created',
			`${req.params.id ? 'Updated' : 'Created'} course ${doc.name}`,
			{ course: doc._id }
		);
		res.status(req.params.id ? 200 : 201).json(doc);
	} catch (e) {
		fail(res, e);
	}
}
export async function archiveCourse(req, res) {
	const doc = await Course.findByIdAndUpdate(req.params.id, { archived: true, status: 'Inactive' }, { new: true });
	if (!doc) return res.status(404).json({ message: 'Course not found.' });
	await logActivity(req, 'course.archived', `Archived course ${doc.name}`, { course: doc._id });
	res.json(doc);
}
export async function students(req, res) {
	try {
		const studentsWithoutId = await Student.find({ $or: [{ studentId: { $exists: false } }, { studentId: null }, { studentId: '' }] });
		for (const student of studentsWithoutId) await student.save();
		const filter = { archived: false };
		if (req.user.role === 'trainer') {
			const mine = await Batch.find({ trainers: req.user._id }).distinct('_id');
			const ids = await BatchEnrollment.find({ batch: { $in: mine }, status: 'Active' }).distinct('student');
			filter._id = { $in: ids };
		}
		if (req.query.batch || req.query.course) {
			const batchFilter = {};
			if (req.query.batch) batchFilter._id = req.query.batch;
			if (req.query.course) batchFilter.course = req.query.course;
			if (req.user.role === 'trainer') batchFilter.trainers = req.user._id;
			const matchingBatches = await Batch.find(batchFilter).distinct('_id');
			const matchingStudents = await BatchEnrollment.find({
				batch: { $in: matchingBatches },
				status: 'Active',
			}).distinct('student');
			filter._id = { $in: matchingStudents };
		}
		if (req.query.search)
			filter.$or = [
				{ name: new RegExp(req.query.search, 'i') },
				{ studentId: new RegExp(req.query.search, 'i') },
				{ email: new RegExp(req.query.search, 'i') },
				{ phone: new RegExp(req.query.search, 'i') },
			];
		if (req.query.status) filter.status = req.query.status;
		await sendList(req, res, Student, filter, { createdAt: -1 });
	} catch (e) {
		fail(res, e);
	}
}
export async function saveStudent(req, res) {
	try {
		const studentData = { ...req.body };
		delete studentData.studentId;
		if (studentData.email !== undefined) {
			studentData.email = String(studentData.email).trim().toLowerCase();
			if (!studentData.email) delete studentData.email;
			else if (await Student.exists({ email: studentData.email, ...(req.params.id ? { _id: { $ne: req.params.id } } : {}) }))
				return res.status(409).json({ message: 'This email is already assigned to another student.' });
		}
		const doc = req.params.id
			? await Student.findOneAndUpdate({ _id: req.params.id, archived: false }, studentData, {
					new: true,
					runValidators: true,
				})
			: await Student.create(studentData);
		if (!doc) return res.status(404).json({ message: 'Student not found.' });
		if (req.params.id) await User.updateOne({ student: doc._id, role: 'student' }, { name: doc.name, email: doc.email, active: doc.status === 'Active' && !doc.archived });
		await logActivity(
			req,
			req.params.id ? 'student.updated' : 'student.created',
			`${req.params.id ? 'Updated' : 'Added'} student ${doc.name}`,
			{ student: doc._id }
		);
		res.status(req.params.id ? 200 : 201).json(doc);
	} catch (e) {
		fail(res, e);
	}
}
export async function importStudents(req, res) {
	const records = req.body.records;
	if (!Array.isArray(records) || !records.length) return res.status(400).json({ message: 'Upload a CSV with student rows first.' });
	if (records.length > 500) return res.status(400).json({ message: 'Import up to 500 students at a time.' });
	const validStatuses = ['Active', 'Inactive', 'Completed'];
	const seenEmails = new Set();
	const errors = [];
	let importedCount = 0;
	for (let index = 0; index < records.length; index += 1) {
		const row = records[index] || {};
		const name = String(row.name || '').trim();
		const phone = String(row.phone || '').trim();
		const email = String(row.email || '').trim().toLowerCase();
		const status = String(row.status || 'Active').trim();
		if (!name || !phone) { errors.push({ row: index + 2, message: 'Name and phone are required.' }); continue; }
		if (status && !validStatuses.includes(status)) { errors.push({ row: index + 2, message: 'Status must be Active, Inactive, or Completed.' }); continue; }
		if (email) {
			if (seenEmails.has(email)) { errors.push({ row: index + 2, message: 'This email appears more than once in the CSV.' }); continue; }
			seenEmails.add(email);
			if (await Student.exists({ email })) { errors.push({ row: index + 2, message: 'This email already belongs to a student.' }); continue; }
		}
		let enrollmentDate;
		if (row.enrollmentDate) {
			enrollmentDate = new Date(row.enrollmentDate);
			if (Number.isNaN(enrollmentDate.getTime())) { errors.push({ row: index + 2, message: 'Enrollment date is invalid.' }); continue; }
		}
		try {
			await Student.create({ name, phone, email: email || undefined, alternatePhone: String(row.alternatePhone || '').trim() || undefined, address: String(row.address || '').trim() || undefined, status: status || 'Active', enrollmentDate, notes: String(row.notes || '').trim() || undefined });
			importedCount += 1;
		} catch (error) {
			errors.push({ row: index + 2, message: error.code === 11000 ? 'This email or student ID already exists.' : error.message || 'Row could not be imported.' });
		}
	}
	if (importedCount) await logActivity(req, 'students.imported', `Imported ${importedCount} student record(s) from CSV`);
	res.json({ importedCount, failedCount: errors.length, errors });
}

export async function studentDataBackup(_req, res) {
	const [students, courses, batches, enrollments, attendance, attendanceCorrections, attendanceBackdateRequests, classSessions, assessments, assessmentAttendance, assessmentResults, notes, certificates, notifications, activityLogs, systemSettings, counters, users] = await Promise.all([
		Student.find().lean(), Course.find().lean(), Batch.find().lean(), BatchEnrollment.find().lean(), Attendance.find().lean(),
		AttendanceCorrection.find().lean(), AttendanceBackdateRequest.find().lean(), ClassSession.find().lean(), Assessment.find().lean(), AssessmentAttendance.find().lean(), AssessmentResult.find().lean(), StudentNote.find().lean(), Certificate.find().lean(), NotificationLog.find().lean(), ActivityLog.find().lean(), SystemSettings.find().lean(), Counter.find().lean(),
		User.find().select('name email role active userId student mustChangePassword createdAt updatedAt').lean(),
	]);
	res.json({
		backupType: 'Ziion student records', formatVersion: 1, generatedAt: new Date().toISOString(),
		collections: { students, courses, batches, enrollments, attendance, attendanceCorrections, attendanceBackdateRequests, classSessions, assessments, assessmentAttendance, assessmentResults, studentNotes: notes, certificates, emailNotificationLogs: notifications, activityLogs, systemSettings, counters, users },
	});
}

export async function certificates(_req, res) {
	res.json(await Certificate.find().populate('student course issuedBy', 'name studentId code email role').sort({ issuedOn: -1 }));
}
export async function issueCertificate(req, res) {
	try {
		const student = await Student.findById(req.body.student);
		const course = await Course.findById(req.body.course);
		if (!student || !course || course.archived) return res.status(404).json({ message: 'Choose an available student and course.' });
		const completions = await BatchEnrollment.find({ student: student._id, status: 'Completed' }).populate({ path: 'batch', match: { course: course._id }, select: 'course' });
		if (!completions.some((enrollment) => enrollment.batch))
			return res.status(400).json({ message: 'A certificate can be issued after the student completes a batch in this course.' });
		const completionDate = new Date(req.body.completionDate);
		if (Number.isNaN(completionDate.getTime())) return res.status(400).json({ message: 'Enter a valid completion date.' });
		const certificate = await Certificate.create({ student: student._id, course: course._id, completionDate, issuedBy: req.user._id });
		await logActivity(req, 'certificate.issued', `Issued ${certificate.certificateNumber} to ${student.name}`, { student: student._id, course: course._id });
		res.status(201).json(await certificate.populate('student course issuedBy', 'name studentId code email role'));
	} catch (error) { fail(res, error); }
}
export async function archiveStudent(req, res) {
	const doc = await Student.findByIdAndUpdate(req.params.id, { archived: true, status: 'Inactive' }, { new: true });
	if (!doc) return res.status(404).json({ message: 'Student not found.' });
	await User.updateOne({ student: doc._id, role: 'student' }, { active: false });
	await logActivity(req, 'student.archived', `Archived student ${doc.name}`, { student: doc._id });
	res.json(doc);
}
export async function deleteStudent(req, res) {
	const student = await Student.findById(req.params.id);
	if (!student) return res.status(404).json({ message: 'Student not found.' });
	const attendanceIds = await Attendance.find({ student: student._id }).distinct('_id');
	await Promise.all([
		AttendanceCorrection.deleteMany({ attendance: { $in: attendanceIds } }),
		Attendance.deleteMany({ student: student._id }),
		AssessmentAttendance.deleteMany({ student: student._id }),
		AssessmentResult.deleteMany({ student: student._id }),
		BatchEnrollment.deleteMany({ student: student._id }),
		NotificationLog.deleteMany({ student: student._id }),
		StudentNote.deleteMany({ student: student._id }),
		Certificate.deleteMany({ student: student._id }),
		User.deleteOne({ student: student._id, role: 'student' }),
		ActivityLog.updateMany({ student: student._id }, { $unset: { student: 1 } }),
	]);
	await Student.deleteOne({ _id: student._id });
	await logActivity(req, 'student.deleted', `Permanently deleted student ${student.name} (${student.studentId})`);
	res.json({ message: `Student ${student.name} and linked portal and academic records were permanently deleted.` });
}
export async function studentProfile(req, res) {
	const student = await Student.findById(req.params.id);
	if (!student) return res.status(404).json({ message: 'Student not found.' });
	if (req.user.role === 'trainer') {
		const mine = await Batch.find({ trainers: req.user._id }).distinct('_id');
		if (
			!(await BatchEnrollment.exists({
				student: student._id,
				batch: { $in: mine },
				status: { $in: ['Active', 'Completed'] },
			}))
		)
			return res.status(403).json({ message: 'You cannot access this student.' });
	}
	const [enrollments, attendance, assessmentAttendance, results, notes] = await Promise.all([
		BatchEnrollment.find({ student: student._id })
			.populate({ path: 'batch', populate: { path: 'course trainers', select: 'name email' } })
			.sort({ createdAt: -1 }),
		Attendance.find({ student: student._id }).populate('batch course trainer').sort({ date: -1 }),
		AssessmentAttendance.find({ student: student._id }).populate('assessment batch').sort({ createdAt: -1 }),
		AssessmentResult.find({ student: student._id }).populate('assessment batch').sort({ createdAt: -1 }),
		StudentNote.find({ student: student._id }).populate('createdBy', 'name role').sort({ createdAt: -1 }),
	]);
	res.json({ student, enrollments, attendance, assessmentAttendance, results, notes });
}
export async function addStudentNote(req, res) {
	const student = await Student.findById(req.params.id);
	if (!student || student.archived) return res.status(404).json({ message: 'Student not found.' });
	if (req.user.role === 'trainer') {
		const assignedBatches = await Batch.find({ trainers: req.user._id }).distinct('_id');
		if (!(await BatchEnrollment.exists({ student: student._id, batch: { $in: assignedBatches }, status: { $in: ['Active', 'Completed'] } })))
			return res.status(403).json({ message: 'You cannot add notes for this student.' });
	}
	const body = String(req.body.body || '').trim();
	if (!body) return res.status(400).json({ message: 'Enter a note before saving.' });
	if (body.length > 3000) return res.status(400).json({ message: 'Notes must be 3,000 characters or fewer.' });
	let followUpDate;
	if (req.body.followUpDate) {
		followUpDate = new Date(req.body.followUpDate);
		if (Number.isNaN(followUpDate.getTime())) return res.status(400).json({ message: 'Enter a valid follow-up date.' });
	}
	const note = await StudentNote.create({ student: student._id, createdBy: req.user._id, body, followUpDate });
	await logActivity(req, 'student.note.created', `Added a follow-up note for ${student.name}`, { student: student._id });
	res.status(201).json(await note.populate('createdBy', 'name role'));
}
export async function updateStudentNote(req, res) {
	const note = await StudentNote.findById(req.params.noteId).populate('student', 'name');
	if (!note) return res.status(404).json({ message: 'Follow-up note not found.' });
	if (req.user.role === 'trainer') {
		const assignedBatches = await Batch.find({ trainers: req.user._id }).distinct('_id');
		if (!(await BatchEnrollment.exists({ student: note.student._id, batch: { $in: assignedBatches }, status: { $in: ['Active', 'Completed'] } })))
			return res.status(403).json({ message: 'You cannot update this student note.' });
	}
	if (!['Open', 'Done'].includes(req.body.status)) return res.status(400).json({ message: 'Choose Open or Done status.' });
	note.status = req.body.status;
	note.completedAt = note.status === 'Done' ? new Date() : undefined;
	await note.save();
	await logActivity(req, 'student.note.updated', `${note.status === 'Done' ? 'Completed' : 'Reopened'} a follow-up note for ${note.student.name}`, { student: note.student._id });
	res.json(await note.populate('createdBy', 'name role'));
}
export async function emailStudentReport(req, res) {
	const student = await Student.findById(req.params.id);
	if (!student) return res.status(404).json({ message: 'Student not found.' });
	if (!student.email?.trim()) return res.status(400).json({ message: 'This student does not have an email address.' });
	let trainerBatches = [];
	if (req.user.role === 'trainer') {
		trainerBatches = await Batch.find({ trainers: req.user._id }).distinct('_id');
		const canViewStudent = await BatchEnrollment.exists({
			student: student._id,
			batch: { $in: trainerBatches },
			status: { $in: ['Active', 'Completed'] },
		});
		if (!canViewStudent) return res.status(403).json({ message: 'You cannot email this student report.' });
	}
	if (!mailIsConfigured()) return res.status(503).json({ message: 'Email is not configured. Add valid Gmail SMTP settings to backend/.env.' });

	const batchScope = req.user.role === 'trainer' ? { batch: { $in: trainerBatches } } : {};
	const [enrollments, attendance, assessmentAttendance, results] = await Promise.all([
		BatchEnrollment.find({ student: student._id, ...batchScope })
			.populate({ path: 'batch', populate: { path: 'course', select: 'name code' } })
			.sort({ createdAt: -1 }),
		Attendance.find({ student: student._id, ...batchScope }).populate('batch course trainer', 'name code').sort({ date: -1 }),
		AssessmentAttendance.find({ student: student._id, ...batchScope }).populate('assessment batch', 'title date name').sort({ createdAt: -1 }),
		AssessmentResult.find({ student: student._id, ...batchScope }).populate('assessment batch', 'title name').sort({ evaluatedAt: -1 }),
	]);
	const message = createStudentReportEmail({ student, enrollments, attendance, assessmentAttendance, results });
	try {
		await sendEmail({ to: student.email, ...message });
	} catch (error) {
		console.error(`[student-report-email] Could not send report for ${student.studentId}: ${error.message}`);
		return res.status(502).json({ message: 'Email could not be sent. Check the SMTP settings and try again.' });
	}
	await logActivity(req, 'student.report.emailed', `Sent the academic report for ${student.name}`, { student: student._id });
	res.json({ message: 'Student report sent successfully.', recipient: student.email });
}
export async function batches(req, res) {
	try {
		const filter = { archived: false };
		if (req.query.status) filter.status = req.query.status;
		if (req.query.search)
			filter.$or = [{ name: new RegExp(req.query.search, 'i') }, { batchId: new RegExp(req.query.search, 'i') }];
		if (req.query.course) filter.course = req.query.course;
		if (req.user.role === 'trainer') filter.trainers = req.user._id;
		await sendList(req, res, Batch, filter, { startDate: -1 }, 'course trainers');
	} catch (e) {
		fail(res, e);
	}
}
export async function batchDetails(req, res) {
	const batch = await Batch.findById(req.params.id)
		.populate('course trainers', 'name code email role')
		.populate('history.changedBy history.previousTrainers history.newTrainers', 'name email role');
	if (!batch || batch.archived) return res.status(404).json({ message: 'Batch not found.' });
	if (req.user.role === 'trainer' && !batch.trainers.some((trainer) => id(trainer) === id(req.user)))
		return res.status(403).json({ message: 'You cannot access this batch.' });
	const [enrollments, attendance, assessments, results, classSessions] = await Promise.all([
		BatchEnrollment.find({ batch: batch._id })
			.populate('student', 'studentId name email phone')
			.sort({ createdAt: -1 }),
		Attendance.find({ batch: batch._id })
			.populate('student trainer', 'studentId name')
			.sort({ date: -1 })
			.limit(500),
		Assessment.find({ batch: batch._id, archived: false }).sort({ date: -1 }),
		AssessmentResult.find({ batch: batch._id })
			.populate('student assessment', 'name title')
			.sort({ updatedAt: -1 }),
		ClassSession.find({ batch: batch._id })
			.populate('trainer', 'name')
			.populate('history.changedBy', 'name')
			.sort({ date: -1 }),
	]);
	const attendanceSummary = {
		total: attendance.length,
		present: attendance.filter((x) => x.status === 'Present').length,
		online: attendance.filter((x) => x.status === 'Online').length,
		late: attendance.filter((x) => x.status === 'Late').length,
		absent: attendance.filter((x) => x.status === 'Absent').length,
		leave: attendance.filter((x) => x.status === 'Leave').length,
	};
	const scored = results.filter((x) => ['Pass', 'Fail'].includes(x.status));
	const performance = {
		averagePercentage: scored.length
			? Math.round(scored.reduce((sum, x) => sum + (x.percentage || 0), 0) / scored.length)
			: 0,
		passPercentage: scored.length
			? Math.round((scored.filter((x) => x.status === 'Pass').length / scored.length) * 100)
			: 0,
	};
	res.json({ batch, enrollments, attendance, assessments, results, classSessions, attendanceSummary, performance });
}

export async function classSessions(req, res) {
	const batchId = req.query.batch;
	if (!batchId) return res.status(400).json({ message: 'A batch is required.' });
	if (!(await assigned(req, batchId))) return res.status(403).json({ message: 'You cannot access this batch.' });
	const filter = { batch: batchId };
	if (req.query.date) {
		const dayKey = String(req.query.date).slice(0, 10);
		if (!/^\d{4}-\d{2}-\d{2}$/.test(dayKey)) return res.status(400).json({ message: 'A valid session date is required.' });
		filter.date = new Date(`${dayKey}T00:00:00.000Z`);
	}
	res.json(await ClassSession.find(filter).populate('trainer', 'name').populate('history.changedBy', 'name').sort({ date: -1 }).limit(1000));
}
export async function saveBatch(req, res) {
	try {
		const body = { ...req.body };
		delete body.batchId;
		if (body.trainers) body.trainers = body.trainers.map((x) => x._id || x);
		if (req.params.id) {
			const existing = await Batch.findById(req.params.id);
			if (!existing || existing.archived) return res.status(404).json({ message: 'Batch not found.' });
			if (existing.status === 'Completed')
				return res.status(409).json({ message: 'Completed batches are read-only.' });
			const previousTrainers = existing.trainers.map(id);
			const newTrainers = (body.trainers || []).map(id);
			const trainersChanged = body.trainers && (previousTrainers.length !== newTrainers.length || previousTrainers.some((trainerId) => !newTrainers.includes(trainerId)));
			Object.assign(existing, body);
			if (trainersChanged) {
				existing.history.push({
					action: 'Trainer reassignment',
					details: 'Batch trainers were changed.',
					previousTrainers,
					newTrainers,
					changedBy: req.user._id,
				});
			}
			existing.history.push({ action: 'Batch updated', details: 'Batch details were updated.', changedBy: req.user._id });
			await existing.save();
			var doc = existing;
		} else {
			body.history = [{ action: 'Batch created', details: 'Batch was created.', newTrainers: body.trainers || [], changedBy: req.user._id }];
			var doc = await Batch.create(body);
		}
		await logActivity(
			req,
			req.params.id ? 'batch.updated' : 'batch.created',
			`${req.params.id ? 'Updated' : 'Created'} batch ${doc.name}`,
			{ batch: doc._id }
		);
		res.status(req.params.id ? 200 : 201).json(await doc.populate('course trainers', 'name code email role'));
	} catch (e) {
		fail(res, e);
	}
}
export async function archiveBatch(req, res) {
	const b = await Batch.findById(req.params.id);
	if (!b) return res.status(404).json({ message: 'Batch not found.' });
	b.status = 'Completed';
	b.history.push({ action: 'Batch completed', details: 'Batch was marked completed.', changedBy: req.user._id });
	await b.save();
	await BatchEnrollment.updateMany({ batch: b._id, status: 'Active' }, { status: 'Completed', endedAt: new Date() });
	await logActivity(req, 'batch.completed', `Completed batch ${b.name}`, { batch: b._id });
	res.json(b);
}
export async function enrollmentList(req, res) {
	const f = {};
	if (req.query.batch) f.batch = req.query.batch;
	if (req.query.student) f.student = req.query.student;
	if (req.query.status) f.status = req.query.status;
	if (req.user.role === 'trainer') {
		const mine = await Batch.find({ trainers: req.user._id }).distinct('_id');
		if (req.query.batch && !mine.some((batchId) => id(batchId) === id(req.query.batch)))
			return res.status(403).json({ message: 'You cannot access enrollments for this batch.' });
		f.batch = req.query.batch || { $in: mine };
	}
	res.json(await BatchEnrollment.find(f).populate('student batch').sort({ createdAt: -1 }));
}
export async function enroll(req, res) {
	try {
		if (!(await assigned(req, req.body.batch)))
			return res.status(403).json({ message: 'You cannot access this batch.' });
		const batch = await Batch.findById(req.body.batch).populate('course', 'name');
		if (!batch || batch.status === 'Completed')
			return res.status(400).json({ message: 'Cannot enroll into a completed batch.' });
		const active = await BatchEnrollment.findOne({ student: req.body.student, batch: batch._id, status: 'Active' });
		if (active) return res.status(409).json({ message: 'Student is already enrolled in this batch.' });
		const student = await Student.findById(req.body.student);
		if (!student) return res.status(404).json({ message: 'Student not found.' });
		let portalAccess = null;
		let temporaryPassword = '';
		let existingAccount = false;
		if (student.email?.trim()) {
			let account = await User.findOne({ email: student.email.trim().toLowerCase() });
			if (account && (account.role !== 'student' || (account.student && id(account.student) !== id(student))))
				return res.status(409).json({ message: 'This email is already used by another portal account.' });
			if (!account) {
				temporaryPassword = randomBytes(12).toString('base64url');
				account = await User.create({ name: student.name, email: student.email, role: 'student', student: student._id, active: true, mustChangePassword: true, password: await bcrypt.hash(temporaryPassword, 12) });
			} else {
				existingAccount = true;
				account.name = student.name;
				account.student = student._id;
				account.active = true;
				await account.save();
			}
		}
		const doc = await BatchEnrollment.create({
			student: req.body.student,
			batch: batch._id,
			history: [{ action: 'Enrolled', toBatch: batch._id, by: req.user._id }],
		});
		await logActivity(req, 'enrollment.created', 'Student enrolled in batch', {
			student: doc.student,
			batch: doc.batch,
		});
		if (student.email?.trim()) {
			let emailSent = false;
			try {
				if (!mailIsConfigured()) throw new Error('SMTP is not configured.');
				await sendEmail({ to: student.email, ...createStudentEnrollmentEmail({ student, batch, course: batch.course, temporaryPassword }) });
				emailSent = true;
			} catch {
				// Enrollment remains complete; return the generated temporary password once so staff can deliver access manually.
			}
			portalAccess = { email: student.email, emailSent, existingAccount, ...(!emailSent && temporaryPassword ? { temporaryPassword } : {}), ...(!emailSent ? { emailError: 'Email could not be sent. Check the SMTP settings and share the login details with the student.' } : {}) };
		} else {
			portalAccess = { missingEmail: true };
		}
		res.status(201).json({ enrollment: await doc.populate('student batch'), portalAccess });
	} catch (e) {
		fail(res, e);
	}
}
export async function transfer(req, res) {
	try {
		const old = await BatchEnrollment.findById(req.params.id);
		if (!old || old.status !== 'Active') return res.status(404).json({ message: 'Active enrollment not found.' });
		const to = await Batch.findById(req.body.batch);
		if (!to || to.status === 'Completed') return res.status(400).json({ message: 'Target batch is unavailable.' });
		const from = await Batch.findById(old.batch);
		if (
			req.user.role === 'trainer' &&
			(!from.trainers.some((x) => id(x) === id(req.user)) || !to.trainers.some((x) => id(x) === id(req.user)))
		)
			return res.status(403).json({ message: 'You cannot transfer students across these batches.' });
		old.status = 'Transferred';
		old.endedAt = new Date();
		old.history.push({
			action: 'Transferred',
			fromBatch: old.batch,
			toBatch: to._id,
			by: req.user._id,
			note: req.body.note,
		});
		await old.save();
		const next = await BatchEnrollment.create({
			student: old.student,
			batch: to._id,
			history: [
				{
					action: 'Transferred in',
					fromBatch: old.batch,
					toBatch: to._id,
					by: req.user._id,
					note: req.body.note,
				},
			],
		});
		await logActivity(req, 'enrollment.transferred', 'Student transferred to another batch', {
			student: old.student,
			batch: to._id,
		});
		res.json({ previous: old, current: await next.populate('student batch') });
	} catch (e) {
		fail(res, e);
	}
}
export async function removeEnrollment(req, res) {
	const doc = await BatchEnrollment.findById(req.params.id);
	if (!doc) return res.status(404).json({ message: 'Enrollment not found.' });
	if (!(await assigned(req, doc.batch))) return res.status(403).json({ message: 'You cannot access this batch.' });
	doc.status = 'Removed';
	doc.endedAt = new Date();
	doc.history.push({ action: 'Removed', fromBatch: doc.batch, by: req.user._id, note: req.body.note });
	await doc.save();
	await logActivity(req, 'enrollment.removed', 'Student removed from batch enrollment', {
		student: doc.student,
		batch: doc.batch,
	});
	res.json(doc);
}
export async function attendanceList(req, res) {
	const f = {};
	for (const k of ['batch', 'student', 'trainer', 'status']) if (req.query[k]) f[k] = req.query[k];
	if (req.query.from || req.query.to)
		f.date = {
			$gte: req.query.from ? new Date(req.query.from) : new Date('2000-01-01'),
			$lte: req.query.to ? new Date(`${req.query.to}T23:59:59.999Z`) : new Date('2100-01-01'),
		};
	if (req.user.role === 'trainer') f.trainer = req.user._id;
	res.json(
		await Attendance.find(f)
			.populate('student batch course trainer', 'name studentId name code email')
			.sort({ date: -1 })
			.limit(2000)
	);
}
export async function saveAttendance(req, res) {
	try {
		const { batch: batchId, date, records } = req.body;
		const topic = String(req.body.topic || '').trim();
		if (!Array.isArray(records) || !records.length)
			return res.status(400).json({ message: 'Attendance records are required.' });
		if (!topic || topic.length > 250)
			return res.status(400).json({ message: 'Enter a class topic up to 250 characters.' });
		if (!(await assigned(req, batchId))) return res.status(403).json({ message: 'You cannot access this batch.' });
		const batch = await Batch.findById(batchId).populate('course');
		if (!batch || batch.status === 'Completed')
			return res.status(400).json({ message: 'Batch is unavailable for attendance.' });
		const dayKey = typeof date === 'string' ? date.slice(0, 10) : '';
		const day = new Date(`${dayKey}T00:00:00.000Z`);
		if (!/^\d{4}-\d{2}-\d{2}$/.test(dayKey) || Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== dayKey)
			return res.status(400).json({ message: 'A valid attendance date is required.' });
		if (dayKey < companyDateKey(batch.startDate))
			return res.status(400).json({ message: `Attendance cannot be marked before the batch start date (${companyDateKey(batch.startDate)}).` });
		if (dayKey > companyDateKey(new Date()))
			return res.status(400).json({ message: 'Attendance cannot be marked for a future date.' });
		let backdatePermission = null;
		const todayKey = companyDateKey(new Date());
		if (dayKey < todayKey) {
			backdatePermission = await AttendanceBackdateRequest.findOne({
				trainer: req.user._id,
				batch: batch._id,
				date: day,
				status: 'Approved',
			});
			if (!backdatePermission && dayKey !== shiftDateKey(todayKey, -1))
				return res.status(403).json({ message: 'Only yesterday can be requested. Older dates require a previously approved permission.' });
			if (!backdatePermission)
				return res.status(403).json({ message: 'Admin approval is required before submitting yesterday’s attendance.' });
		}
		const studentIds = records.map((r) => id(r.student));
		if (new Set(studentIds).size !== studentIds.length)
			return res.status(400).json({ message: 'Each student can appear only once per submission.' });
		const enrollments = await BatchEnrollment.find({ batch: batchId, status: 'Active', student: { $in: studentIds } }).select('student enrolledAt');
		const enrollmentDates = new Map(enrollments.map((enrollment) => [id(enrollment.student), companyDateKey(enrollment.enrolledAt)]));
		if (records.some((r) => !enrollmentDates.has(id(r.student))))
			return res.status(400).json({ message: 'Every student must be actively enrolled in this batch.' });
		if (records.some((r) => dayKey < enrollmentDates.get(id(r.student))))
			return res.status(400).json({ message: 'Attendance cannot be marked for a student before their enrollment date.' });
		if (records.some((r) => !['Present', 'Online', 'Absent', 'Late', 'Leave'].includes(r.status)))
			return res.status(400).json({ message: 'Invalid attendance status.' });
		const settings = await SystemSettings.findOneAndUpdate(
			{ key: 'institute' },
			{ $setOnInsert: { key: 'institute' } },
			{ upsert: true, new: true, setDefaultsOnInsert: true }
		);
		const existing = await Attendance.find({ student: { $in: studentIds }, batch: batchId, date: day });
		if (existing.some((a) => a.locked))
			return res.status(409).json({ message: 'Attendance is locked. Submit a correction request.' });
		if (existing.some((a) => id(a.trainer) !== id(req.user)))
			return res.status(403).json({ message: 'You cannot modify another trainer’s attendance.' });
		const saved = [];
		for (const row of records) {
			const doc = await Attendance.findOneAndUpdate(
				{ student: row.student, batch: batchId, date: day },
				{
					$set: {
						course: batch.course._id,
						trainer: req.user._id,
						status: row.status,
						updatedBy: req.user._id,
						locked: settings.attendanceLockOnSubmit,
					},
					$setOnInsert: { createdBy: req.user._id },
				},
				{ new: true, upsert: true, runValidators: true }
			);
			saved.push(doc);
		}
		let session = await ClassSession.findOne({ batch: batchId, date: day });
		if (!session) {
			session = new ClassSession({
				batch: batchId,
				date: day,
				topic,
				trainer: req.user._id,
				createdBy: req.user._id,
				updatedBy: req.user._id,
				history: [{ topic, changedBy: req.user._id }],
			});
		} else if (session.topic !== topic) {
			session.topic = topic;
			session.trainer = req.user._id;
			session.updatedBy = req.user._id;
			session.history.push({ topic, changedBy: req.user._id });
		}
		await session.save();
		if (settings.attendanceLockOnSubmit)
			await Attendance.updateMany({ _id: { $in: saved.map((x) => x._id) } }, { locked: true });
		if (backdatePermission) {
			backdatePermission.status = 'Used';
			backdatePermission.usedAt = new Date();
			await backdatePermission.save();
		}
		await logActivity(req, 'attendance.submitted', `Submitted attendance for ${batch.name}`, { batch: batch._id });
		res.json({ count: saved.length, records: saved, session });
	} catch (e) {
		fail(res, e);
	}
}
export async function correctionRequest(req, res) {
	try {
		const settings = await SystemSettings.findOneAndUpdate(
			{ key: 'institute' },
			{ $setOnInsert: { key: 'institute' } },
			{ upsert: true, new: true, setDefaultsOnInsert: true }
		);
		if (!settings.trainerCorrectionRequestsEnabled)
			return res.status(403).json({ message: 'Attendance correction requests are currently disabled.' });
		const attendance = await Attendance.findById(req.body.attendance);
		if (!attendance || !(await assigned(req, attendance.batch)))
			return res.status(404).json({ message: 'Attendance record not found.' });
		if (!attendance.locked)
			return res.status(400).json({ message: 'Correction requests are only for locked attendance.' });
		if (!req.body.reason || !['Present', 'Online', 'Absent', 'Late', 'Leave'].includes(req.body.newStatus))
			return res.status(400).json({ message: 'A reason and valid new status are required.' });
		if (req.body.newStatus === attendance.status)
			return res.status(400).json({ message: 'New status must differ from current status.' });
		const doc = await AttendanceCorrection.create({
			attendance: attendance._id,
			requestedBy: req.user._id,
			previousStatus: attendance.status,
			newStatus: req.body.newStatus,
			reason: req.body.reason,
		});
		await logActivity(
			req,
			'attendance.correction.requested',
			`Requested attendance change from ${attendance.status} to ${req.body.newStatus}`,
			{ batch: attendance.batch, student: attendance.student }
		);
		res.status(201).json(doc);
	} catch (e) {
		fail(res, e);
	}
}
export async function corrections(req, res) {
	const f = req.user.role === 'trainer' ? { requestedBy: req.user._id } : {};
	if (req.query.status) f.status = req.query.status;
	if (req.query.student) f.attendance = { $in: await Attendance.find({ student: req.query.student }).distinct('_id') };
	res.json(
		await AttendanceCorrection.find(f)
			.populate({ path: 'attendance', populate: 'student batch' })
			.populate('requestedBy reviewedBy', 'name role')
			.sort({ createdAt: -1 })
	);
}
export async function attendanceBackdateRequests(req, res) {
	const filter = req.user.role === 'trainer' ? { trainer: req.user._id } : {};
	if (req.query.batch) filter.batch = req.query.batch;
	if (req.query.status) filter.status = req.query.status;
	if (req.query.date) {
		const day = new Date(`${req.query.date}T00:00:00.000Z`);
		if (Number.isNaN(day.getTime())) return res.status(400).json({ message: 'A valid attendance date is required.' });
		filter.date = day;
	}
	const requests = await AttendanceBackdateRequest.find(filter)
		.populate('trainer batch reviewedBy', 'name batchId role')
		.sort({ createdAt: -1 })
		.limit(500);
	res.json(requests);
}
export async function createAttendanceBackdateRequest(req, res) {
	try {
		const { batch: batchId, date, reason } = req.body;
		if (!mongoose.isValidObjectId(batchId) || typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !reason?.trim())
			return res.status(400).json({ message: 'Select a batch, choose yesterday, and provide a reason.' });
		const day = new Date(`${date}T00:00:00.000Z`);
		if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== date)
			return res.status(400).json({ message: 'A valid attendance date is required.' });
		const today = companyDateKey(new Date());
		if (date !== shiftDateKey(today, -1))
			return res.status(400).json({ message: 'Backdate permission can only be requested for yesterday.' });
		const batch = await Batch.findById(batchId);
		if (!batch || !(await assigned(req, batchId)))
			return res.status(404).json({ message: 'Assigned batch not found.' });
		if (date < companyDateKey(batch.startDate))
			return res.status(400).json({ message: 'The requested date is before this batch started.' });
		const existing = await AttendanceBackdateRequest.findOne({ trainer: req.user._id, batch: batchId, date: day, status: { $in: ['Pending', 'Approved', 'Used'] } });
		if (existing) return res.status(409).json({ message: `A backdate request for this batch and date is already ${existing.status.toLowerCase()}.` });
		const request = await AttendanceBackdateRequest.create({ trainer: req.user._id, batch: batchId, date: day, reason: reason.trim() });
		await logActivity(req, 'attendance.backdate.requested', `Requested permission to mark attendance for ${date} in ${batch.name}`, { batch: batch._id });
		res.status(201).json(request);
	} catch (e) {
		fail(res, e);
	}
}
export async function reviewAttendanceBackdateRequest(req, res) {
	try {
		if (typeof req.body.approved !== 'boolean')
			return res.status(400).json({ message: 'Choose whether to approve or reject this request.' });
		const request = await AttendanceBackdateRequest.findById(req.params.id).populate('batch');
		if (!request) return res.status(404).json({ message: 'Backdate request not found.' });
		if (request.status !== 'Pending') return res.status(409).json({ message: 'This backdate request has already been reviewed.' });
		request.status = req.body.approved ? 'Approved' : 'Rejected';
		request.reviewedBy = req.user._id;
		request.reviewedAt = new Date();
		await request.save();
		await logActivity(req, `attendance.backdate.${request.status.toLowerCase()}`, `${request.status} backdate attendance request for ${request.batch.name}`, { batch: request.batch._id });
		res.json(request);
	} catch (e) {
		fail(res, e);
	}
}
export async function reviewCorrection(req, res) {
	try {
		if (req.user.role === 'admin') {
			const settings = await SystemSettings.findOne({ key: 'institute' });
			if (settings?.adminCorrectionApprovalEnabled === false)
				return res.status(403).json({ message: 'Admin correction approval is disabled by Super Admin.' });
		}
		const doc = await AttendanceCorrection.findById(req.params.id).populate('attendance');
		if (!doc) return res.status(404).json({ message: 'Correction not found.' });
		if (doc.status !== 'Pending') return res.status(409).json({ message: 'Correction was already reviewed.' });
		doc.status = req.body.approved ? 'Approved' : 'Rejected';
		doc.reviewedBy = req.user._id;
		doc.reviewedAt = new Date();
		if (req.body.approved) {
			doc.attendance.status = doc.newStatus;
			doc.attendance.updatedBy = req.user._id;
			doc.attendance.locked = true;
			await doc.attendance.save();
		}
		await doc.save();
		await logActivity(req, 'attendance.correction.reviewed', `${doc.status} attendance correction`, {
			batch: doc.attendance.batch,
			student: doc.attendance.student,
		});
		res.json(doc);
	} catch (e) {
		fail(res, e);
	}
}
export async function assessments(req, res) {
	const f = { archived: false };
	if (req.query.batch) f.batch = req.query.batch;
	if (req.query.course) f.course = req.query.course;
	if (req.query.student) f.student = req.query.student;
	if (req.query.search) f.title = new RegExp(req.query.search, 'i');
	if (req.user.role === 'trainer') {
		const mine = await Batch.find({ trainers: req.user._id }).distinct('_id');
		f.batch = { $in: mine };
	}
	await sendList(req, res, Assessment, f, { date: -1 }, 'course batch createdBy');
}
export async function saveAssessment(req, res) {
	try {
		// Accept the common misspelling from older forms and normalize it before enum validation.
		if (typeof req.body.type === 'string' && req.body.type.trim().toLowerCase() === 'weekly assesment') {
			req.body.type = 'Weekly Assessment';
		}
		const batch = await Batch.findById(req.body.batch).populate('course');
		if (!batch || !(await assigned(req, batch._id)))
			return res.status(403).json({ message: 'You cannot create assessments for this batch.' });
		if (String(batch.course._id) !== String(req.body.course))
			return res.status(400).json({ message: 'Course does not match the selected batch.' });
		if (Number(req.body.passingMarks) > Number(req.body.maximumMarks))
			return res.status(400).json({ message: 'Passing marks cannot exceed maximum marks.' });
		const body = { ...req.body, createdBy: req.user._id };
		if (req.file)
			body.file = {
				filename: `${Date.now()}-${Math.random().toString(36).slice(2)}${path.extname(req.file.originalname).toLowerCase()}`,
				originalName: req.file.originalname,
				mimetype: req.file.mimetype,
				size: req.file.size,
				data: req.file.buffer,
			};
		let doc;
		if (req.params.id) {
			const old = await Assessment.findById(req.params.id);
			if (!old) return res.status(404).json({ message: 'Assessment not found.' });
			if (req.user.role === 'trainer' && id(old.createdBy) !== id(req.user))
				return res.status(403).json({ message: 'You cannot modify another trainer’s assessment.' });
			doc = await Assessment.findByIdAndUpdate(req.params.id, body, { new: true, runValidators: true });
		} else doc = await Assessment.create(body);
		await logActivity(
			req,
			req.params.id ? 'assessment.updated' : 'assessment.created',
			`${req.params.id ? 'Updated' : 'Created'} assessment ${doc.title}`,
			{ batch: doc.batch, assessment: doc._id }
		);
		const responseDoc = doc.toObject();
		if (responseDoc.file) delete responseDoc.file.data;
		res.status(req.params.id ? 200 : 201).json(responseDoc);
	} catch (e) {
		fail(res, e);
	}
}
export async function assessmentAttendance(req, res) {
	try {
		const a = await Assessment.findById(req.params.id);
		if (!a || !(await assigned(req, a.batch))) return res.status(404).json({ message: 'Assessment not found.' });
		if (req.method === 'GET')
			return res.json(
				await AssessmentAttendance.find({ assessment: a._id })
					.populate('student', 'name studentId')
					.sort({ createdAt: 1 })
			);
		const { records } = req.body;
		if (!Array.isArray(records) || !records.length)
			return res.status(400).json({ message: 'Attendance records are required.' });
		if (new Set(records.map((r) => id(r.student))).size !== records.length)
			return res.status(400).json({ message: 'Each student can appear only once.' });
		const enrolled = new Set(
			(await BatchEnrollment.find({ batch: a.batch, status: 'Active' }).distinct('student')).map(id)
		);
		if (records.some((r) => !enrolled.has(id(r.student))))
			return res.status(400).json({ message: 'Student is not enrolled in this batch.' });
		if (records.some((r) => !['Present', 'Absent', 'Exempted'].includes(r.status)))
			return res.status(400).json({ message: 'Invalid assessment attendance status.' });
		const oldRows = await AssessmentAttendance.find({
			assessment: a._id,
			student: { $in: records.map((r) => r.student) },
		});
		if (req.user.role === 'trainer' && oldRows.some((r) => id(r.updatedBy || r.createdBy) !== id(req.user)))
			return res.status(403).json({ message: 'You cannot modify another trainer’s assessment attendance.' });
		for (const r of records)
			await AssessmentAttendance.findOneAndUpdate(
				{ assessment: a._id, student: r.student },
				{
					$set: { batch: a.batch, status: r.status, updatedBy: req.user._id },
					$setOnInsert: { createdBy: req.user._id },
				},
				{ upsert: true, new: true, runValidators: true }
			);
		await logActivity(req, 'assessment.attendance.submitted', `Submitted assessment attendance for ${a.title}`, {
			batch: a.batch,
			assessment: a._id,
		});
		res.json({ count: records.length });
	} catch (e) {
		fail(res, e);
	}
}
export async function results(req, res) {
	const f = {};
	if (req.query.assessment) f.assessment = req.query.assessment;
	if (req.query.student) f.student = req.query.student;
	if (req.user.role === 'trainer') {
		const mine = await Batch.find({ trainers: req.user._id }).distinct('_id');
		f.batch = { $in: mine };
	}
	if (req.method === 'GET')
		return res.json(
			await AssessmentResult.find(f)
				.populate('student assessment batch', 'name studentId title batchId')
				.sort({ updatedAt: -1 })
		);
	try {
		const { assessment: aid, records } = req.body;
		const a = await Assessment.findById(aid);
		if (!a || !(await assigned(req, a.batch))) return res.status(404).json({ message: 'Assessment not found.' });
		if (!Array.isArray(records) || !records.length)
			return res.status(400).json({ message: 'Result records are required.' });
		if (new Set(records.map((r) => id(r.student))).size !== records.length)
			return res.status(400).json({ message: 'Each student can appear only once.' });
		const enrolled = new Set(
			(await BatchEnrollment.find({ batch: a.batch, status: 'Active' }).distinct('student')).map(id)
		);
		if (records.some((r) => !enrolled.has(id(r.student))))
			return res.status(400).json({ message: 'Student is not enrolled in this batch.' });
		if (
			records.some(
				(r) =>
					!['Absent', 'Exempted'].includes(r.status) &&
					(!Number.isFinite(Number(r.marksObtained)) ||
						Number(r.marksObtained) < 0 ||
						Number(r.marksObtained) > a.maximumMarks)
			)
		)
			return res.status(400).json({ message: 'Marks must be between 0 and maximum marks.' });
		for (const r of records) {
			const status = ['Absent', 'Exempted'].includes(r.status)
				? r.status
				: Number(r.marksObtained) >= a.passingMarks
					? 'Pass'
					: 'Fail';
			const old = await AssessmentResult.findOne({ assessment: aid, student: r.student });
			if (old && req.user.role === 'trainer' && id(old.updatedBy || old.createdBy) !== id(req.user))
				return res.status(403).json({ message: 'You cannot modify another trainer’s result.' });
			const update = {
				assessment: aid,
				student: r.student,
				batch: a.batch,
				maximumMarks: a.maximumMarks,
				marksObtained: ['Absent', 'Exempted'].includes(status) ? undefined : Number(r.marksObtained),
				percentage: ['Absent', 'Exempted'].includes(status)
					? undefined
					: Math.round((Number(r.marksObtained) / a.maximumMarks) * 10000) / 100,
				status,
				remarks: r.remarks || '',
				updatedBy: req.user._id,
			};
			if (old) {
				old.history.push({
					marksObtained: old.marksObtained,
					status: old.status,
					remarks: old.remarks,
					modifiedBy: req.user._id,
				});
				Object.assign(old, update);
				await old.save();
			} else await AssessmentResult.create({ ...update, createdBy: req.user._id });
		}
		await logActivity(req, 'assessment.results.submitted', `Submitted results for ${a.title}`, {
			batch: a.batch,
			assessment: a._id,
		});
		res.json({ count: records.length });
	} catch (e) {
		fail(res, e);
	}
}
export async function activityLogs(req, res) {
	const f = {};
	if (req.query.type) f.type = req.query.type;
	if (req.query.trainer) f.user = req.query.trainer;
	if (req.query.batch) f.batch = req.query.batch;
	if (req.query.course) f.course = req.query.course;
	if (req.query.student) f.student = req.query.student;
	if (req.query.activity) f.type = req.query.activity;
	if (req.query.from || req.query.to)
		f.createdAt = {
			$gte: req.query.from ? new Date(req.query.from) : new Date('2000-01-01'),
			$lte: req.query.to ? new Date(`${req.query.to}T23:59:59.999Z`) : new Date(),
		};
	await sendList(req, res, ActivityLog, f, { createdAt: -1 }, 'user batch course student assessment');
}

export async function getSettings(_req, res) {
	const settings = await SystemSettings.findOneAndUpdate(
		{ key: 'institute' },
		{ $setOnInsert: { key: 'institute' } },
		{ upsert: true, new: true, setDefaultsOnInsert: true }
	);
	res.json(settings);
}
export async function updateSettings(req, res) {
	const allowed = ['attendanceLockOnSubmit', 'trainerCorrectionRequestsEnabled', 'adminCorrectionApprovalEnabled'];
	for (const key of allowed)
		if (typeof req.body[key] !== 'boolean')
			return res.status(400).json({ message: `${key} must be true or false.` });
	const settings = await SystemSettings.findOneAndUpdate(
		{ key: 'institute' },
		{ $set: Object.fromEntries(allowed.map((key) => [key, req.body[key]])) },
		{ upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
	);
	await logActivity(req, 'settings.attendance.updated', 'Updated attendance and correction permissions');
	res.json(settings);
}
export async function users(req, res) {
	const f = { role: { $in: req.user.role === 'superadmin' ? ['admin', 'trainer', 'student'] : ['admin', 'trainer'] } };
	if (req.query.role && f.role.$in.includes(req.query.role)) f.role = req.query.role;
	if (req.query.search)
		f.$or = [{ name: new RegExp(req.query.search, 'i') }, { email: new RegExp(req.query.search, 'i') }, { userId: new RegExp(req.query.search, 'i') }];
	const usersWithoutId = await User.find({ role: { $in: ['admin', 'trainer'] }, $or: [{ userId: { $exists: false } }, { userId: null }, { userId: '' }] });
	for (const user of usersWithoutId) {
		user.userId = await generateId('team-member', 'ZT-TEAM');
		await user.save();
	}
	await sendList(req, res, User, f, { createdAt: -1 });
}
export async function saveUser(req, res) {
	try {
		const { name, email, password, role, active } = req.body;
		if (!['admin', 'trainer', 'student'].includes(role))
			return res.status(400).json({ message: 'Unsupported portal role.' });
		const data = { name, email, role, active: active !== false };
		let doc;
		if (req.params.id) {
			doc = await User.findById(req.params.id).select('+password');
			if (!doc || doc.role === 'superadmin' || (role === 'student' && doc.role !== 'student')) return res.status(404).json({ message: 'User not found.' });
			if (doc.role === 'student' && role !== 'student') return res.status(400).json({ message: 'Student portal accounts must remain linked to student records.' });
			Object.assign(doc, data);
			if (password) {
				if (password.length < 12)
					return res.status(400).json({ message: 'Password must be at least 12 characters.' });
				doc.password = await bcrypt.hash(password, 12);
				doc.mustChangePassword = true;
			}
			await doc.save();
		} else {
			if (role === 'student') return res.status(400).json({ message: 'Student portal accounts are created when a student is enrolled.' });
			if (!password || password.length < 12)
				return res.status(400).json({ message: 'Password must be at least 12 characters.' });
			doc = await User.create({ ...data, password: await bcrypt.hash(password, 12) });
		}
		await logActivity(
			req,
			req.params.id ? 'user.updated' : 'user.created',
			`${req.params.id ? 'Updated' : 'Created'} ${role} account ${doc.name}`
		);
		res.status(req.params.id ? 200 : 201).json({
			id: doc.id,
			userId: doc.userId,
			name: doc.name,
			email: doc.email,
			role: doc.role,
			active: doc.active,
		});
	} catch (e) {
		fail(res, e);
	}
}
async function studentDashboard(req, res) {
	if (!req.user.student) return res.status(403).json({ message: 'Student portal is not linked to a student record.' });
	const student = await Student.findById(req.user.student).select('name studentId email status enrollmentDate');
	if (!student || student.archived) return res.status(404).json({ message: 'Student record is unavailable.' });
	const enrollments = await BatchEnrollment.find({ student: student._id, status: { $in: ['Active', 'Completed'] } })
		.populate({ path: 'batch', populate: { path: 'course', select: 'name code' } }).sort({ createdAt: -1 });
	const batchIds = enrollments.map((e) => e.batch?._id).filter(Boolean);
	const [attendanceRows, attendanceCounts, results, assessments, certificates] = await Promise.all([
		Attendance.find({ student: student._id }).sort({ date: -1 }).limit(100),
		Attendance.aggregate([
			{ $match: { student: student._id } },
			{
				$group: {
					_id: null,
					total: { $sum: 1 },
					attended: { $sum: { $cond: [{ $in: ['$status', ['Present', 'Online', 'Late']] }, 1, 0] } },
				},
			},
		]),
		AssessmentResult.find({ student: student._id }).populate('assessment batch', 'title name batchId').sort({ updatedAt: -1 }).limit(20),
		Assessment.find({ batch: { $in: batchIds }, archived: false }).populate('batch course', 'name code').sort({ date: -1 }).limit(100),
		Certificate.find({ student: student._id }).populate('course', 'name').sort({ issuedOn: -1 }),
	]);
	const attended = attendanceCounts[0]?.attended || 0;
	const attendanceTotal = attendanceCounts[0]?.total || 0;
	const attendancePercentage = attendanceTotal ? Math.round((attended / attendanceTotal) * 100) : null;
	const upcomingAssessments = assessments.filter((assessment) => new Date(assessment.date).getTime() >= Date.now()).sort((a, b) => new Date(a.date) - new Date(b.date));
	const pendingAssessments = upcomingAssessments.filter((assessment) => !results.some((result) => id(result.assessment) === id(assessment._id)));
	res.json({ student, enrollments, attendance: attendanceRows, results, assessments, upcomingAssessments, attendancePercentage, attendanceTotal, pendingAssessments, certificates });
}

export async function dashboard(req, res) {
	if (req.user.role === 'student') return studentDashboard(req, res);
	const mine = req.user.role === 'trainer' ? await Batch.find({ trainers: req.user._id }).distinct('_id') : null;
	const trainerStudentIds = mine
		? await BatchEnrollment.distinct('student', { batch: { $in: mine }, status: 'Active' })
		: [];
	const batchFilter = { archived: false, ...(mine ? { _id: { $in: mine } } : {}) };
	const now = new Date();
	const todayStart = new Date(now);
	todayStart.setUTCHours(0, 0, 0, 0);
	const tomorrow = new Date(todayStart);
	tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
	const sixMonthsAgo = new Date(now);
	sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 5, 1);
	sixMonthsAgo.setHours(0, 0, 0, 0);
	const todayKey = now.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'Asia/Kolkata' });
	const [
		batchRows,
		activeStudentCount,
		courseCount,
		trainerCount,
		adminCount,
		attendanceToday,
		pendingCorrections,
		pendingCorrectionRequests,
		pendingBackdateRequests,
		assessmentsCount,
		activities,
		recentAdmissions,
		upcomingAssessments,
		assignedBatches,
		courseDistribution,
		trainerDistribution,
		monthlyAttendance,
		recentResults,
		lowAttendanceStudents,
	] = await Promise.all([
		Batch.find(batchFilter).select('status weeklySchedule name'),
		mine
			? trainerStudentIds.length
			: Student.countDocuments({ archived: false, status: 'Active' }),
		Course.countDocuments({ archived: false, status: 'Active' }),
		req.user.role === 'trainer' ? 0 : User.countDocuments({ role: 'trainer', active: true }),
		req.user.role === 'superadmin' ? User.countDocuments({ role: 'admin', active: true }) : 0,
		Attendance.find({
			...(mine ? { batch: { $in: mine } } : {}),
			date: { $gte: todayStart, $lt: tomorrow },
		}).select('status batch'),
		req.user.role === 'trainer' ? 0 : AttendanceCorrection.countDocuments({ status: 'Pending' }),
		req.user.role === 'trainer' ? AttendanceCorrection.countDocuments({ requestedBy: req.user._id, status: 'Pending' }) : 0,
		AttendanceBackdateRequest.countDocuments({ status: 'Pending', ...(req.user.role === 'trainer' ? { trainer: req.user._id } : {}) }),
		Assessment.countDocuments({ ...(mine ? { batch: { $in: mine } } : {}), archived: false }),
		ActivityLog.find(mine ? { batch: { $in: mine } } : {})
			.sort({ createdAt: -1 })
			.limit(8),
		req.user.role === 'trainer'
			? []
			: Student.find({ archived: false }).sort({ createdAt: -1 }).limit(5).select('name studentId createdAt'),
		Assessment.find({ ...(mine ? { batch: { $in: mine } } : {}), archived: false, date: { $gte: todayStart } })
			.populate('batch course', 'name code')
			.sort({ date: 1 })
			.limit(6),
		Batch.find({ ...batchFilter, status: 'Active' }).select('weeklySchedule'),
		BatchEnrollment.aggregate([
			{ $match: { status: 'Active', ...(mine ? { batch: { $in: mine } } : {}) } },
			{ $lookup: { from: 'batches', localField: 'batch', foreignField: '_id', as: 'batch' } },
			{ $unwind: '$batch' },
			{ $group: { _id: '$batch.course', students: { $addToSet: '$student' } } },
			{ $lookup: { from: 'courses', localField: '_id', foreignField: '_id', as: 'course' } },
			{ $unwind: '$course' },
			{ $project: { name: '$course.name', students: { $size: '$students' } } },
			{ $sort: { students: -1 } },
		]),
		Batch.aggregate([
			{ $match: batchFilter },
			{ $unwind: '$trainers' },
			{ $group: { _id: '$trainers', batches: { $sum: 1 } } },
			{ $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'trainer' } },
			{ $unwind: '$trainer' },
			{ $project: { name: '$trainer.name', batches: 1 } },
			{ $sort: { batches: -1 } },
			{ $limit: 8 },
		]),
		Attendance.aggregate([
			{ $match: { ...(mine ? { batch: { $in: mine } } : {}), date: { $gte: sixMonthsAgo } } },
			{
				$group: {
					_id: { $dateToString: { format: '%Y-%m', date: '$date', timezone: 'Asia/Kolkata' } },
					total: { $sum: 1 },
					present: { $sum: { $cond: [{ $in: ['$status', ['Present', 'Online', 'Late']] }, 1, 0] } },
				},
			},
			{ $sort: { _id: 1 } },
		]),
		AssessmentResult.find(mine ? { batch: { $in: mine } } : {})
			.populate('student assessment batch', 'name title batchId')
			.sort({ updatedAt: -1 })
			.limit(6),
		req.user.role === 'trainer'
			? Attendance.aggregate([
					{ $match: { student: { $in: trainerStudentIds || [] } } },
					{ $group: { _id: '$student', total: { $sum: 1 }, attended: { $sum: { $cond: [{ $in: ['$status', ['Present', 'Online', 'Late']] }, 1, 0] } } } },
					{ $lookup: { from: 'students', localField: '_id', foreignField: '_id', as: 'student' } },
					{ $unwind: '$student' },
					{ $match: { 'student.archived': false, 'student.status': 'Active', total: { $gt: 0 } } },
					{ $project: { _id: '$student._id', name: '$student.name', studentId: '$student.studentId', total: 1, percentage: { $round: [{ $multiply: [{ $divide: ['$attended', '$total'] }, 100] }, 0] } } },
					{ $match: { percentage: { $lt: 75 } } },
					{ $sort: { percentage: 1, name: 1 } },
					{ $limit: 50 },
				])
			: [],
	]);
	const activeBatchIds = assignedBatches
		.filter((b) => !b.weeklySchedule?.length || b.weeklySchedule.includes(todayKey))
		.map((b) => b._id);
	const attendanceTodayBatchIds = new Set(attendanceToday.map((a) => id(a.batch)));
	const attendancePending = activeBatchIds.filter((batchId) => !attendanceTodayBatchIds.has(id(batchId))).length;
	const pendingResultAssessments = await Assessment.find({
		...(mine ? { batch: { $in: mine } } : {}),
		archived: false,
		date: { $lt: tomorrow },
	}).select('_id');
	const [submittedResultCounts, enrollmentCounts] = await Promise.all([
		AssessmentResult.aggregate([
			{ $match: { assessment: { $in: pendingResultAssessments.map((a) => a._id) } } },
			{ $group: { _id: '$assessment', count: { $sum: 1 } } },
		]),
		BatchEnrollment.aggregate([
			{ $match: { batch: { $in: pendingResultAssessments.map((a) => a.batch) }, status: 'Active' } },
			{ $group: { _id: '$batch', count: { $sum: 1 } } },
		]),
	]);
	const resultCountByAssessment = new Map(submittedResultCounts.map((x) => [id(x._id), x.count]));
	const enrollmentCountByBatch = new Map(enrollmentCounts.map((x) => [id(x._id), x.count]));
	const resultsPending = pendingResultAssessments.filter(
		(a) => (resultCountByAssessment.get(id(a._id)) || 0) < (enrollmentCountByBatch.get(id(a.batch)) || 0)
	).length;
	const batchCounts = {
		active: batchRows.filter((b) => b.status === 'Active').length,
		upcoming: batchRows.filter((b) => b.status === 'Upcoming').length,
		completed: batchRows.filter((b) => b.status === 'Completed').length,
	};
	const scoredResultStats = await AssessmentResult.aggregate([
		{ $match: { ...(mine ? { batch: { $in: mine } } : {}), status: { $in: ['Pass', 'Fail'] } } },
		{
			$group: {
				_id: null,
				average: { $avg: '$percentage' },
				total: { $sum: 1 },
				passed: { $sum: { $cond: [{ $eq: ['$status', 'Pass'] }, 1, 0] } },
			},
		},
	]);
	const assessmentPerformance = scoredResultStats[0]
		? {
				averagePercentage: Math.round(scoredResultStats[0].average || 0),
				passPercentage: Math.round((scoredResultStats[0].passed / scoredResultStats[0].total) * 100),
				total: scoredResultStats[0].total,
			}
		: { averagePercentage: 0, passPercentage: 0, total: 0 };
	const result = {
		...(req.user.role !== 'admin' ? { students: activeStudentCount } : {}),
		courses: courseCount,
		batches: batchRows.length,
		batchCounts,
		trainers: trainerCount,
		admins: adminCount,
		attendanceToday: attendanceToday.length,
		presentToday: attendanceToday.filter((x) => ['Present', 'Online', 'Late'].includes(x.status)).length,
		onlineToday: attendanceToday.filter((x) => x.status === 'Online').length,
		attendancePercent: attendanceToday.length
			? Math.round(
					(attendanceToday.filter((x) => ['Present', 'Online', 'Late'].includes(x.status)).length /
						attendanceToday.length) *
						100
				)
			: 0,
		classesToday: activeBatchIds.length,
		attendancePending,
		attendancePendingBatches: req.user.role === 'trainer'
			? assignedBatches.filter((batch) => activeBatchIds.some((batchId) => id(batchId) === id(batch._id)) && !attendanceTodayBatchIds.has(id(batch._id))).map((batch) => ({ _id: batch._id, name: batch.name }))
			: [],
		assessments: assessmentsCount,
		resultsPending,
		pendingCorrections,
		pendingCorrectionRequests,
		pendingBackdateRequests,
		recentActivities: activities,
		recentAdmissions,
		upcomingAssessments,
		...(req.user.role !== 'admin' ? { courseDistribution } : {}),
		trainerDistribution,
		monthlyAttendance,
		assessmentPerformance,
		recentResults,
		lowAttendanceStudents,
	};
	res.json(result);
}
export async function reports(req, res) {
	const range =
		req.query.from || req.query.to
			? {
					$gte: req.query.from ? new Date(req.query.from) : new Date('2000-01-01'),
					$lte: req.query.to ? new Date(`${req.query.to}T23:59:59.999Z`) : new Date(),
				}
			: null;
	const mine = req.user.role === 'trainer' ? await Batch.find({ trainers: req.user._id }).distinct('_id') : null;
	const batchIds = req.query.course ? await Batch.find({ course: req.query.course }).distinct('_id') : null;
	const attendanceFilter = {};
	const resultFilter = {};
	const activityFilter = {};
	if (req.query.course) {
		attendanceFilter.course = req.query.course;
		activityFilter.course = req.query.course;
	}
	if (req.query.student) {
		attendanceFilter.student = req.query.student;
		resultFilter.student = req.query.student;
		activityFilter.student = req.query.student;
	}
	if (req.query.trainer && !mine) {
		attendanceFilter.trainer = req.query.trainer;
		resultFilter.updatedBy = req.query.trainer;
		activityFilter.user = req.query.trainer;
	}
	if (req.query.assessment) resultFilter.assessment = req.query.assessment;
	if (range) {
		attendanceFilter.date = range;
		resultFilter.evaluatedAt = range;
		activityFilter.createdAt = range;
	}
	let selectedBatches = req.query.batch ? [req.query.batch] : batchIds;
	if (selectedBatches && batchIds && req.query.batch)
		selectedBatches = selectedBatches.filter((batchId) => batchIds.some((x) => id(x) === id(batchId)));
	if (mine) {
		selectedBatches = selectedBatches ? selectedBatches.filter((x) => mine.some((m) => id(m) === id(x))) : mine;
		activityFilter.user = req.user._id;
	}
	if (selectedBatches) {
		attendanceFilter.batch = { $in: selectedBatches };
		resultFilter.batch = { $in: selectedBatches };
		activityFilter.batch = { $in: selectedBatches };
	}
	const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
	const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 25));
	const paginated = Boolean(req.query.page);
	const fetch = async (Model, filter, populate, sort) => {
		let query = Model.find(filter).populate(populate).sort(sort);
		if (paginated) {
			const [items, total] = await Promise.all([
				query.skip((page - 1) * limit).limit(limit),
				Model.countDocuments(filter),
			]);
			return { items, total, page, limit, pages: Math.ceil(total / limit) };
		}
		return query.limit(5000);
	};
	const [attendance, results, activity] = await Promise.all([
		fetch(Attendance, attendanceFilter, 'student batch course trainer', { date: -1 }),
		fetch(AssessmentResult, resultFilter, 'student batch assessment', { evaluatedAt: -1 }),
		fetch(ActivityLog, activityFilter, 'user batch course student assessment', { createdAt: -1 }),
	]);
	res.json({ attendance, results, activity });
}
export async function reportSummary(req, res) {
	const type = req.query.type;
	const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
	const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 25));
	const match = {};
	const objectId = (value) => mongoose.isValidObjectId(value) ? new mongoose.Types.ObjectId(value) : null;
	if (req.query.batch && objectId(req.query.batch)) match.batch = objectId(req.query.batch);
	if (req.query.course && objectId(req.query.course)) match.course = objectId(req.query.course);
	if (req.query.student && objectId(req.query.student)) match.student = objectId(req.query.student);
	if (req.query.trainer && objectId(req.query.trainer)) match.trainer = objectId(req.query.trainer);
	if (req.user.role === 'trainer') {
		const mine = await Batch.find({ trainers: req.user._id }).distinct('_id');
		const valid = req.query.batch && !mine.some((x) => id(x) === req.query.batch) ? [] : req.query.batch ? [req.query.batch] : mine;
		match.batch = { $in: req.query.course ? await Batch.find({ _id: { $in: valid }, course: req.query.course }).distinct('_id') : valid };
		match.trainer = req.user._id;
	}
	if (req.query.from || req.query.to) match.date = { $gte: req.query.from ? new Date(req.query.from) : new Date('2000-01-01'), $lte: req.query.to ? new Date(`${req.query.to}T23:59:59.999Z`) : new Date() };
	let Model = Attendance;
	let pipeline;
	if (type === 'courseEnrollment') {
		Model = BatchEnrollment;
		const enrollMatch = { status: 'Active' };
		if (req.query.student && objectId(req.query.student)) enrollMatch.student = objectId(req.query.student);
		if (req.query.from || req.query.to) enrollMatch.enrolledAt = { $gte: req.query.from ? new Date(req.query.from) : new Date('2000-01-01'), $lte: req.query.to ? new Date(`${req.query.to}T23:59:59.999Z`) : new Date() };
		const enrollmentTrainer = req.user.role === 'trainer' ? req.user._id : objectId(req.query.trainer);
		pipeline = [{ $match: enrollMatch }, { $lookup: { from: 'batches', localField: 'batch', foreignField: '_id', as: 'batch' } }, { $unwind: '$batch' }, ...(objectId(req.query.batch) ? [{ $match: { 'batch._id': objectId(req.query.batch) } }] : []), ...(objectId(req.query.course) ? [{ $match: { 'batch.course': objectId(req.query.course) } }] : []), ...(enrollmentTrainer ? [{ $match: { 'batch.trainers': enrollmentTrainer } }] : []), { $group: { _id: '$batch.course', students: { $addToSet: '$student' }, enrollments: { $sum: 1 } } }, { $lookup: { from: 'courses', localField: '_id', foreignField: '_id', as: 'course' } }, { $unwind: '$course' }, { $project: { _id: 1, name: '$course.name', students: { $size: '$students' }, enrollments: 1 } }, { $sort: { students: -1 } }];
	} else if (['studentPerformance', 'batchPerformance', 'assessmentPerformance'].includes(type)) {
		Model = AssessmentResult;
		const resultMatch = {};
		if (match.batch) resultMatch.batch = match.batch;
		if (match.student) resultMatch.student = match.student;
		if (req.query.assessment && objectId(req.query.assessment)) resultMatch.assessment = objectId(req.query.assessment);
		if (req.query.course && objectId(req.query.course)) {
			const courseBatches = await Batch.find({ course: objectId(req.query.course) }).distinct('_id');
			resultMatch.batch = { $in: courseBatches };
		}
		if (req.user.role === 'trainer') {
			const assignedBatches = await Batch.find({ trainers: req.user._id }).distinct('_id');
			const allowedBatches = resultMatch.batch?.$in || (resultMatch.batch ? [resultMatch.batch] : assignedBatches);
			resultMatch.batch = { $in: allowedBatches.filter((batchId) => assignedBatches.some((x) => id(x) === id(batchId))) };
		} else if (objectId(req.query.trainer)) {
			const trainerBatches = await Batch.find({ trainers: objectId(req.query.trainer) }).distinct('_id');
			if (resultMatch.batch?.$in) resultMatch.batch.$in = resultMatch.batch.$in.filter((batchId) => trainerBatches.some((x) => id(x) === id(batchId)));
			else resultMatch.batch = { $in: trainerBatches };
		}
		if (req.query.from || req.query.to) resultMatch.evaluatedAt = { $gte: req.query.from ? new Date(req.query.from) : new Date('2000-01-01'), $lte: req.query.to ? new Date(`${req.query.to}T23:59:59.999Z`) : new Date() };
		const [collection, label, grouping] = type === 'studentPerformance' ? ['students', 'student', '$student'] : type === 'batchPerformance' ? ['batches', 'batch', '$batch'] : ['assessments', 'assessment', '$assessment'];
		pipeline = [{ $match: resultMatch }, { $group: { _id: grouping, records: { $sum: 1 }, averagePercent: { $avg: '$percentage' }, passed: { $sum: { $cond: [{ $eq: ['$status', 'Pass'] }, 1, 0] } }, failed: { $sum: { $cond: [{ $eq: ['$status', 'Fail'] }, 1, 0] } } } }, { $lookup: { from: collection, localField: '_id', foreignField: '_id', as: label } }, { $unwind: `$${label}` }, { $project: { _id: 1, name: type === 'assessmentPerformance' ? `$${label}.title` : `$${label}.name`, studentId: `$${label}.studentId`, records: 1, averagePercent: { $round: ['$averagePercent', 1] }, passed: 1, failed: 1, passRate: { $round: [{ $multiply: [{ $divide: ['$passed', '$records'] }, 100] }, 1] } } }, { $sort: { averagePercent: -1 } }];
	} else {
		const grouping = { monthlyAttendance: { $dateToString: { format: '%Y-%m', date: '$date', timezone: 'Asia/Kolkata' } }, studentAttendance: '$student', batchAttendance: '$batch', trainerAttendance: '$trainer' }[type];
		if (!grouping) return res.status(400).json({ message: 'Unknown report summary type.' });
		pipeline = [{ $match: match }, { $group: { _id: grouping, total: { $sum: 1 }, present: { $sum: { $cond: [{ $eq: ['$status', 'Present'] }, 1, 0] } }, online: { $sum: { $cond: [{ $eq: ['$status', 'Online'] }, 1, 0] } }, late: { $sum: { $cond: [{ $eq: ['$status', 'Late'] }, 1, 0] } }, absent: { $sum: { $cond: [{ $eq: ['$status', 'Absent'] }, 1, 0] } }, leave: { $sum: { $cond: [{ $eq: ['$status', 'Leave'] }, 1, 0] } } } }];
		if (type !== 'monthlyAttendance') {
			const [collection, label] = type === 'studentAttendance' ? ['students', 'student'] : type === 'batchAttendance' ? ['batches', 'batch'] : ['users', 'trainer'];
			pipeline.push({ $lookup: { from: collection, localField: '_id', foreignField: '_id', as: label } }, { $unwind: `$${label}` }, { $project: { _id: 1, name: `$${label}.name`, studentId: `$${label}.studentId`, total: 1, present: 1, online: 1, late: 1, absent: 1, leave: 1, percentage: { $round: [{ $multiply: [{ $divide: [{ $add: ['$present', '$online', '$late'] }, '$total'] }, 100] }, 1] } } });
		} else pipeline.push({ $project: { month: '$_id', total: 1, present: 1, online: 1, late: 1, absent: 1, leave: 1, percentage: { $round: [{ $multiply: [{ $divide: [{ $add: ['$present', '$online', '$late'] }, '$total'] }, 100] }, 1] } } });
		pipeline.push({ $sort: type === 'monthlyAttendance' ? { _id: 1 } : { total: -1 } });
	}
	const [facet] = await Model.aggregate([...pipeline, { $facet: { items: [{ $skip: (page - 1) * limit }, { $limit: limit }], meta: [{ $count: 'total' }] } }]);
	const total = facet?.meta?.[0]?.total || 0;
	res.json({ items: facet?.items || [], total, page, limit, pages: Math.ceil(total / limit) });
}
