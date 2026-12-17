import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';

const publicUser = (user) => ({ id: user.id, name: user.name, email: user.email, role: user.role, mustChangePassword: user.mustChangePassword });

export async function login(req, res, next) {
	try {
		const email = String(req.body.email || '')
			.trim()
			.toLowerCase();
		const password = String(req.body.password || '');
		if (!email || !password) return res.status(400).json({ message: 'Email and password are required.' });
		const user = await User.findOne({ email }).select('+password');
		if (!user || !(await bcrypt.compare(password, user.password)))
			return res.status(401).json({ message: 'Email or password is incorrect.' });
		if (!user.active)
			return res.status(403).json({ message: 'This account has been deactivated. Contact an administrator.' });
		const token = jwt.sign({ sub: user.id, role: user.role }, process.env.JWT_SECRET, {
			expiresIn: process.env.JWT_EXPIRES_IN || '1d',
		});
		res.json({ token, user: publicUser(user) });
	} catch (error) {
		next(error);
	}
}

export async function me(req, res) {
	res.json({ user: publicUser(req.user) });
}

export async function changePassword(req, res, next) {
	try {
		const currentPassword = String(req.body.currentPassword || '');
		const newPassword = String(req.body.newPassword || '');
		if (newPassword.length < 12) return res.status(400).json({ message: 'New password must be at least 12 characters.' });
		const user = await User.findById(req.user._id).select('+password');
		if (!user || !(await bcrypt.compare(currentPassword, user.password)))
			return res.status(400).json({ message: 'Current password is incorrect.' });
		user.password = await bcrypt.hash(newPassword, 12);
		user.mustChangePassword = false;
		await user.save();
		res.json({ message: 'Password updated successfully.' });
	} catch (error) { next(error); }
}
