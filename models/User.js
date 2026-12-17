import mongoose from 'mongoose';
import generateId from '../utils/generateId.js';

const userSchema = new mongoose.Schema(
	{
		userId: { type: String, unique: true, sparse: true, trim: true },
		name: { type: String, required: true, trim: true },
		email: { type: String, required: true, unique: true, lowercase: true, trim: true },
		password: { type: String, required: true, select: false },
		role: { type: String, enum: ['superadmin', 'admin', 'trainer', 'student'], required: true },
		student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', unique: true, sparse: true },
		mustChangePassword: { type: Boolean, default: false },
		active: { type: Boolean, default: true },
	},
	{ timestamps: true }
);

userSchema.pre('validate', async function () {
	if (!this.userId) this.userId = await generateId('team-member', 'ZT-TEAM');
});

export default mongoose.model('User', userSchema);
