import mongoose from 'mongoose';
const schema = new mongoose.Schema(
	{
		student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
		batch: { type: mongoose.Schema.Types.ObjectId, ref: 'Batch', required: true },
		course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
		trainer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
		date: { type: Date, required: true },
		status: { type: String, enum: ['Present', 'Online', 'Absent', 'Late', 'Leave'], required: true },
		locked: { type: Boolean, default: false },
		createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
		updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
	},
	{ timestamps: true }
);
schema.index({ student: 1, batch: 1, date: 1 }, { unique: true });
export default mongoose.model('Attendance', schema);
