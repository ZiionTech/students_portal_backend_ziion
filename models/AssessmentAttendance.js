import mongoose from 'mongoose';
const schema = new mongoose.Schema(
	{
		assessment: { type: mongoose.Schema.Types.ObjectId, ref: 'Assessment', required: true },
		student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
		batch: { type: mongoose.Schema.Types.ObjectId, ref: 'Batch', required: true },
		status: { type: String, enum: ['Present', 'Absent', 'Exempted'], required: true },
		createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
		updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
	},
	{ timestamps: true }
);
schema.index({ assessment: 1, student: 1 }, { unique: true });
export default mongoose.model('AssessmentAttendance', schema);
