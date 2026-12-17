import mongoose from 'mongoose';

const schema = new mongoose.Schema({
	student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true, index: true },
	createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
	body: { type: String, required: true, trim: true, maxlength: 3000 },
	followUpDate: Date,
	status: { type: String, enum: ['Open', 'Done'], default: 'Open' },
	completedAt: Date,
}, { timestamps: true });

schema.index({ student: 1, createdAt: -1 });
export default mongoose.model('StudentNote', schema);
