const express = require('express');
const router = express.Router();
const shiprocketService = require('../services/shiprocketService');
const { calculateShipping } = require('../services/shippingService');

// @desc    Check Shiprocket connection status
// @route   GET /api/shipping/status
router.get('/status', async (req, res) => {
  const token = await shiprocketService.getToken();
  res.json({
    connected: !!token,
    message: token ? 'Shiprocket API Connected & Active' : 'Shiprocket offline fallback active (Awaiting API user email)',
    emailConfigured: !!process.env.SHIPROCKET_EMAIL,
    passwordConfigured: !!process.env.SHIPROCKET_PASSWORD
  });
});

// @desc    Calculate distance and shipping rate against delivery partner
// @route   POST /api/shipping/calculate
router.post('/calculate', async (req, res) => {
  try {
    const {
      deliveryPostcode,
      pincode,
      zip,
      pickupPostcode,
      shippingMethod = 'standard',
      weightKg = 0.5,
      subtotal = 0,
      cod = 0
    } = req.body;

    const targetPin = deliveryPostcode || pincode || zip;
    if (!targetPin) {
      return res.status(400).json({
        success: false,
        message: 'Delivery PIN code is required to calculate shipping.'
      });
    }

    const calculation = await calculateShipping({
      deliveryPostcode: targetPin,
      pickupPostcode,
      shippingMethod,
      weightKg,
      subtotal,
      cod
    });

    res.json(calculation);
  } catch (error) {
    console.error('Shipping calculation error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to calculate shipping charges.',
      error: error.message
    });
  }
});

// @desc    Calculate distance and shipping rate via GET query
// @route   GET /api/shipping/calculate
router.get('/calculate', async (req, res) => {
  try {
    const {
      deliveryPostcode,
      pincode,
      zip,
      pickupPostcode,
      shippingMethod = 'standard',
      weightKg = 0.5,
      subtotal = 0,
      cod = 0
    } = req.query;

    const targetPin = deliveryPostcode || pincode || zip;
    if (!targetPin) {
      return res.status(400).json({
        success: false,
        message: 'Delivery PIN code is required to calculate shipping.'
      });
    }

    const calculation = await calculateShipping({
      deliveryPostcode: targetPin,
      pickupPostcode,
      shippingMethod,
      weightKg: Number(weightKg) || 0.5,
      subtotal: Number(subtotal) || 0,
      cod: Number(cod) || 0
    });

    res.json(calculation);
  } catch (error) {
    console.error('Shipping calculation error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to calculate shipping charges.',
      error: error.message
    });
  }
});

// @desc    Check courier serviceability by Indian Pincode
// @route   POST /api/shipping/serviceability
router.post('/serviceability', async (req, res) => {
  const { pickupPostcode, deliveryPostcode, weightKg, cod } = req.body;
  const result = await shiprocketService.checkServiceability(pickupPostcode, deliveryPostcode, weightKg, cod);
  res.json(result);
});

// @desc    Track shipment by AWB number
// @route   GET /api/shipping/track/:awb
router.get('/track/:awb', async (req, res) => {
  const { awb } = req.params;
  const trackingData = await shiprocketService.trackByAWB(awb);
  if (!trackingData) {
    return res.status(404).json({
      success: false,
      message: `Tracking info for AWB ${awb} currently in transit with express delivery network.`
    });
  }
  res.json({ success: true, data: trackingData });
});

module.exports = router;
