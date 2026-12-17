import mongoose from 'mongoose';
import generateId from '../utils/generateId.js';
const schema = new mongoose.Schema(
	{
		studentId: { type: String, unique: true, index: true },
		name: { type: String, required: true, trim: true },
		email: { type: String, lowercase: true, trim: true, set: (value) => value ? String(value).trim().toLowerCase() : undefined },
		phone: { type: String, required: true, trim: true },
		alternatePhone: String,
		address: String,
		enrollmentDate: { type: Date, default: Date.now },
		status: { type: String, enum: ['Active', 'Inactive', 'Completed'], default: 'Active' },
		notes: String,
		archived: { type: Boolean, default: false },
	},
	{ timestamps: true }
);
schema.index({ email: 1 }, { unique: true, partialFilterExpression: { email: { $type: 'string', $gt: '' } } });
schema.pre('validate', async function () {
	if (!this.studentId) {
		this.studentId = await generateId('student', 'ZT-STU');
	}
});
export default mongoose.model('Student', schema);
