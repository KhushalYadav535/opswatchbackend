import express from 'express';
import jwt from 'jsonwebtoken';
import validator from 'validator';
import User from '../models/User.js';
import { authenticateToken, requireRole } from '../middleware/auth.js';
import emailService from '../services/emailService.js';

const router = express.Router();

router.get('/', authenticateToken, requireRole(['admin']), async (req, res) => {
  try {
    const { page = 1, limit = 20, search, role, status } = req.query;
    
    let query = {};
    
    if (search) {
      query.$or = [
        { name: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } }
      ];
    }
    
    if (role) {
      query.role = role;
    }
    
    if (status) {
      query.isActive = status === 'active';
    }

    const users = await User.find(query)
      .sort({ createdAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit);

    const total = await User.countDocuments(query);

    res.json({
      success: true,
      data: {
        users,
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
          total,
          pages: Math.ceil(total / limit)
        }
      }
    });
  } catch (error) {
    console.error('Get team members error:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Failed to fetch team members' 
    });
  }
});

router.post('/invite', authenticateToken, requireRole(['admin']), async (req, res) => {
  try {
    const { email, role = 'viewer' } = req.body;

    if (!email) {
      return res.status(400).json({ 
        success: false, 
        error: 'Email is required' 
      });
    }

    if (!validator.isEmail(email)) {
      return res.status(400).json({ 
        success: false, 
        error: 'Invalid email format' 
      });
    }

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({ 
        success: false, 
        error: 'User with this email already exists' 
      });
    }

    const inviteToken = jwt.sign(
      { email, role },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    );

    const inviteExpiry = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    const user = new User({
      email,
      role,
      isActive: false,
      inviteToken,
      inviteExpiry
    });

    await user.save();

    try {
      await emailService.sendInviteEmail({
        recipientEmail: email,
        inviterName: req.user.name,
        inviteToken,
        companyName: 'Monitoring System'
      });

      res.status(201).json({
        success: true,
        message: 'Invitation sent successfully',
        data: {
          email,
          role,
          inviteExpiry
        }
      });
    } catch (emailError) {
      console.error('Failed to send invite email:', emailError);
      
      await User.findByIdAndDelete(user._id);
      
      res.status(500).json({ 
        success: false, 
        error: 'Failed to send invitation email' 
      });
    }
  } catch (error) {
    console.error('Invite member error:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Failed to send invitation' 
    });
  }
});

router.patch('/:id/role', authenticateToken, requireRole(['admin']), async (req, res) => {
  try {
    const { role } = req.body;

    if (!['admin', 'editor', 'viewer'].includes(role)) {
      return res.status(400).json({ 
        success: false, 
        error: 'Invalid role' 
      });
    }

    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({ 
        success: false, 
        error: 'User not found' 
      });
    }

    if (user._id.toString() === req.user._id.toString()) {
      return res.status(400).json({ 
        success: false, 
        error: 'Cannot change your own role' 
      });
    }

    user.role = role;
    await user.save();

    res.json({
      success: true,
      message: 'User role updated successfully',
      data: { user }
    });
  } catch (error) {
    console.error('Update role error:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Failed to update user role' 
    });
  }
});

router.patch('/:id/revoke', authenticateToken, requireRole(['admin']), async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({ 
        success: false, 
        error: 'User not found' 
      });
    }

    if (user._id.toString() === req.user._id.toString()) {
      return res.status(400).json({ 
        success: false, 
        error: 'Cannot revoke your own access' 
      });
    }

    user.isActive = false;
    await user.save();

    res.json({
      success: true,
      message: 'User access revoked successfully'
    });
  } catch (error) {
    console.error('Revoke access error:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Failed to revoke user access' 
    });
  }
});

router.patch('/:id/reactivate', authenticateToken, requireRole(['admin']), async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({ 
        success: false, 
        error: 'User not found' 
      });
    }

    user.isActive = true;
    await user.save();

    res.json({
      success: true,
      message: 'User reactivated successfully',
      data: { user }
    });
  } catch (error) {
    console.error('Reactivate user error:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Failed to reactivate user' 
    });
  }
});

router.delete('/:id', authenticateToken, requireRole(['admin']), async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({ 
        success: false, 
        error: 'User not found' 
      });
    }

    if (user._id.toString() === req.user._id.toString()) {
      return res.status(400).json({ 
        success: false, 
        error: 'Cannot delete your own account' 
      });
    }

    await User.findByIdAndDelete(req.params.id);

    res.json({
      success: true,
      message: 'User deleted successfully'
    });
  } catch (error) {
    console.error('Delete user error:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Failed to delete user' 
    });
  }
});

export default router;
