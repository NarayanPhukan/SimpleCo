const CustomRequest = require('../models/CustomRequest');
const { createNotificationInternal } = require('./notificationController');
const { sendCustomerUpdateEmail } = require('../services/emailService');

const generateRequestId = () => {
  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const suffix = Math.floor(10000 + Math.random() * 90000);
  return `BGC-CUST-${yy}${mm}${dd}-${suffix}`;
};

// @desc    Submit a bespoke custom order / commission request
// @route   POST /api/custom-orders
// @access  Public
exports.createCustomRequest = async (req, res) => {
  try {
    const {
      name = '',
      whatsapp = '',
      location = '',
      email = '',
      category = 'Custom Crochet Commission',
      budget = '₹1,000 – ₹2,500',
      description = '',
      demoId = '',
      demoTitle = '',
      demoImage = '',
      referenceImage = ''
    } = req.body || {};

    const cleanName = String(name || '').trim();
    const cleanWhatsapp = String(whatsapp || '').trim();
    const cleanLocation = String(location || '').trim();
    const cleanEmail = String(email || req.authUser?.email || '').trim().toLowerCase();
    const cleanDesc = String(description || '').trim();

    if (!cleanName) {
      return res.status(400).json({ success: false, message: 'Please enter your name.' });
    }
    const digitCount = cleanWhatsapp.replace(/\D/g, '').length;
    if (digitCount < 8 || digitCount > 15) {
      return res.status(400).json({ success: false, message: 'Please provide a valid WhatsApp number (8–15 digits).' });
    }
    if (!cleanLocation) {
      return res.status(400).json({ success: false, message: 'Please enter your city / location.' });
    }

    const requestId = generateRequestId();
    const doc = await CustomRequest.create({
      requestId,
      name: cleanName.slice(0, 100),
      whatsapp: cleanWhatsapp.slice(0, 30),
      location: cleanLocation.slice(0, 140),
      email: cleanEmail.slice(0, 140),
      category: String(category || 'Custom Crochet Commission').trim().slice(0, 100),
      budget: String(budget || '₹1,000 – ₹2,500').trim().slice(0, 60),
      description: cleanDesc.slice(0, 2000),
      demoId: String(demoId || '').slice(0, 80),
      demoTitle: String(demoTitle || '').slice(0, 140),
      demoImage: String(demoImage || '').slice(0, 200000),
      referenceImage: String(referenceImage || '').slice(0, 250000),
      status: 'new',
      createdAt: new Date()
    });

    // Notify Admin Dashboard & Android Admin App in real-time (SSE + persisted alert)
    createNotificationInternal({
      recipient: 'admin',
      role: 'admin',
      type: 'custom_request',
      title: `New Custom Order Enquiry (${requestId})`,
      message: `${cleanName} (${cleanLocation}) requested "${demoTitle || category}". WhatsApp: ${cleanWhatsapp}`,
      data: {
        requestId,
        name: cleanName,
        whatsapp: cleanWhatsapp,
        location: cleanLocation,
        demoTitle: String(demoTitle || '')
      }
    }).catch(() => {});

    // Notify studio inbox via email (best effort, non-blocking)
    const studioEmail = (process.env.STUDIO_ADMIN_EMAIL || 'babygurlcrochet@gmail.com').trim();
    sendCustomerUpdateEmail({
      to: studioEmail,
      name: 'BabyyGurll Studio',
      title: `New Custom Order Request ${requestId} from ${cleanName}`,
      message: [
        `Customer: ${cleanName}`,
        `WhatsApp: ${cleanWhatsapp}`,
        `Location: ${cleanLocation}`,
        cleanEmail ? `Email: ${cleanEmail}` : null,
        `Category: ${category}`,
        demoTitle ? `Demo Inspiration Selected: ${demoTitle}` : null,
        `Budget: ${budget}`,
        cleanDesc ? `Notes: ${cleanDesc}` : null
      ].filter(Boolean).join('\n'),
      ctaLabel: 'Open Studio Admin Portal →'
    }).catch(() => {});

    if (cleanEmail) {
      sendCustomerUpdateEmail({
        to: cleanEmail,
        name: cleanName,
        title: `Custom Order Request Received (${requestId})`,
        message: `Thank you for sharing your custom crochet idea with BabyyGurll!\n\nOur maker will message you on WhatsApp (${cleanWhatsapp}) shortly with yarn palette ideas and timeline.\n\nRequested Style: ${demoTitle || category}\nLocation: ${cleanLocation}`
      }).catch(() => {});
    }

    res.status(201).json({
      success: true,
      message: `Custom order request ${requestId} received! We'll message you on WhatsApp soon.`,
      data: doc
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to save custom order enquiry: ' + error.message });
  }
};

// @desc    Get all custom order requests (Admin only)
// @route   GET /api/custom-orders
// @access  Admin
exports.getCustomRequests = async (_req, res) => {
  try {
    const raw = await CustomRequest.find({});
    const list = (Array.isArray(raw) ? raw : []).sort(
      (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
    );
    res.json({ success: true, count: list.length, data: list });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to load custom orders: ' + error.message });
  }
};

// @desc    Update custom request status or note (Admin only)
// @route   PATCH /api/custom-orders/:id
// @access  Admin
exports.updateCustomRequestStatus = async (req, res) => {
  try {
    const { status, adminNote } = req.body || {};
    const updates = {};
    if (status) updates.status = String(status).trim();
    if (adminNote !== undefined) updates.adminNote = String(adminNote);
    const updated = await CustomRequest.findByIdAndUpdate(req.params.id, updates, { new: true });
    if (!updated) {
      return res.status(404).json({ success: false, message: 'Custom order enquiry not found' });
    }
    res.json({ success: true, data: updated });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to update enquiry: ' + error.message });
  }
};

// @desc    Delete custom order request (Admin only)
// @route   DELETE /api/custom-orders/:id
// @access  Admin
exports.deleteCustomRequest = async (req, res) => {
  try {
    const deleted = await CustomRequest.findByIdAndDelete(req.params.id);
    if (!deleted) {
      return res.status(404).json({ success: false, message: 'Custom order enquiry not found' });
    }
    res.json({ success: true, message: 'Custom request deleted' });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to delete enquiry: ' + error.message });
  }
};
