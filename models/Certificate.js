import mongoose from 'mongoose';
import generateId from '../utils/generateId.js';

const schema = new mongoose.Schema({
	certificateNumber: { type: String, unique: true, required: true },
	student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
	course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
	issuedOn: { type: Date, default: Date.now },
	completionDate: { type: Date, required: true },
	issuedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });

schema.index({ student: 1, course: 1 }, { unique: true });
schema.pre('validate', async function () {
	if (!this.certificateNumber) this.certificateNumber = await generateId('certificate', 'ZT-CERT');
});

export default mongoose.model('Certificate', schema);
