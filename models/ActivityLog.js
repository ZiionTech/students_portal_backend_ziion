import mongoose from 'mongoose';
const schema = new mongoose.Schema(
	{
		user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
		userName: String,
		role: String,
		type: { type: String, required: true },
		description: { type: String, required: true },
		batch: { type: mongoose.Schema.Types.ObjectId, ref: 'Batch' },
		course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course' },
		student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student' },
		assessment: { type: mongoose.Schema.Types.ObjectId, ref: 'Assessment' },
		metadata: mongoose.Schema.Types.Mixed,
	},
	{ timestamps: true }
);
schema.index({ createdAt: -1 });
export default mongoose.model('ActivityLog', schema);
