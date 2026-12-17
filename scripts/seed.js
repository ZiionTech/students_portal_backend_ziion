import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import User from '../models/User.js';
import Course from '../models/Course.js';
import Batch from '../models/Batch.js';
import Student from '../models/Student.js';
import BatchEnrollment from '../models/BatchEnrollment.js';

// Resolve the environment file next to the backend package so this script also
// works when invoked from the repository root.
dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)) });

if (!process.env.MONGO_URI) throw new Error('Set MONGO_URI before seeding.');
const password = process.env.SEED_PASSWORD;
if (!password || password.length < 12) throw new Error('Set SEED_PASSWORD to a value at least 12 characters long.');
await mongoose.connect(process.env.MONGO_URI);
const accounts = [
	{ name: 'Super Admin', email: process.env.SEED_SUPERADMIN_EMAIL || 'superadmin@example.com', role: 'superadmin' },
	{ name: 'Company Admin', email: process.env.SEED_ADMIN_EMAIL || 'admin@example.com', role: 'admin' },
	{ name: 'Trainer One', email: process.env.SEED_TRAINER1_EMAIL || 'trainer1@example.com', role: 'trainer' },
	{ name: 'Trainer Two', email: process.env.SEED_TRAINER2_EMAIL || 'trainer2@example.com', role: 'trainer' },
];
for (const account of accounts)
	await User.updateOne(
		{ email: account.email },
		{ $set: { ...account, password: await bcrypt.hash(password, 12), active: true } },
		{ upsert: true }
	);
const [trainer1, trainer2] = await Promise.all([
	User.findOne({ email: accounts[2].email }),
	User.findOne({ email: accounts[3].email }),
]);
const courseRows = [
	['MERN Stack Development', 'MERN-101', 'Full Stack Development', '16 weeks'],
	['Data Analytics', 'DATA-101', 'Data', '12 weeks'],
	['Cloud & DevOps', 'CLOUD-101', 'Cloud', '14 weeks'],
];
const courses = [];
for (const [name, code, category, duration] of courseRows)
	courses.push(
		await Course.findOneAndUpdate(
			{ code },
			{ $setOnInsert: { name, code, category, duration, status: 'Active' } },
			{ upsert: true, new: true, setDefaultsOnInsert: true }
		)
	);
const batchRows = [
	['MERN Evening', 'MERN-EVE-01', courses[0], trainer1],
	['Data Analytics Weekend', 'DATA-WE-01', courses[1], trainer2],
];
const batches = [];
for (const [name, batchId, course, trainer] of batchRows)
	batches.push(
		await Batch.findOneAndUpdate(
			{ batchId },
			{
				$setOnInsert: {
					name,
					batchId,
					course: course._id,
					trainers: [trainer._id],
					startDate: new Date(),
					expectedCompletionDate: new Date(Date.now() + 100 * 86400000),
					classTimings: '6:00 PM – 8:00 PM',
					weeklySchedule: ['Monday', 'Wednesday', 'Friday'],
					status: 'Active',
				},
			},
			{ upsert: true, new: true, setDefaultsOnInsert: true }
		)
	);
const samples = [
	['Aarav Sharma', 'aarav@example.com', '9876500001'],
	['Meera Patel', 'meera@example.com', '9876500002'],
	['Riya Singh', 'riya@example.com', '9876500003'],
	['Kabir Khan', 'kabir@example.com', '9876500004'],
];
for (let i = 0; i < samples.length; i++) {
	const [name, email, phone] = samples[i];
	const student = await Student.findOneAndUpdate(
		{ email },
		{ $setOnInsert: { name, email, phone, status: 'Active' } },
		{ upsert: true, new: true, setDefaultsOnInsert: true }
	);
	const batch = batches[i % 2];
	await BatchEnrollment.updateOne(
		{ student: student._id, batch: batch._id, status: 'Active' },
		{ $setOnInsert: { student: student._id, batch: batch._id, enrolledAt: new Date(), status: 'Active' } },
		{ upsert: true }
	);
}
console.log(
	`Seeded ${accounts.length} development accounts, ${courses.length} courses, ${batches.length} batches, and ${samples.length} students. All accounts use the SEED_PASSWORD value.`
);
await mongoose.disconnect();
