import mongoose from 'mongoose';
import generateId from '../utils/generateId.js';
const schema = new mongoose.Schema(
	{
		name: { type: String, required: true, trim: true },
		code: { type: String, unique: true, uppercase: true, trim: true },
		description: String,
		category: String,
		duration: String,
		syllabus: String,
		status: { type: String, enum: ['Active', 'Inactive'], default: 'Active' },
		archived: { type: Boolean, default: false },
	},
	{ timestamps: true }
);
schema.pre('validate', async function () {
	if (!this.code) this.code = await generateId('course', 'ZT-CRS');
});
export default mongoose.model('Course', schema);
