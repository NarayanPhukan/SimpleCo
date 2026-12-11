// Shiprocket API Integration Service
// Official API Docs: https://apidocs.shiprocket.in/

const https = require('https');
const dns = require('dns').promises;

const SHIPROCKET_BASE_URL = 'https://apiv2.shiprocket.in/v1/external';

let cachedToken = null;
let tokenExpiresAt = null;
let resolvedShiprocketIPs = null;
let cachedPickupInfo = null;
let pickupCachedAt = null;

async function getShiprocketIPs() {
  if (resolvedShiprocketIPs && resolvedShiprocketIPs.length > 0) return resolvedShiprocketIPs;
  try {
    const resolver = new dns.Resolver();
    resolver.setServers(['8.8.8.8', '1.1.1.1']);
    resolvedShiprocketIPs = await resolver.resolve4('apiv2.shiprocket.in');
    return resolvedShiprocketIPs;
  } catch (e) {
    return null;
  }
}

async function requestShiprocket(endpointPath, options = {}) {
  // Try standard fetch first
  try {
    const res = await fetch(`${SHIPROCKET_BASE_URL}${endpointPath}`, options);
    const data = await res.json();
    return { ok: res.ok, status: res.status, data };
  } catch (err) {
    // Fallback to direct HTTPS request using public DNS resolvers if local DNS fails
    try {
      const ips = await getShiprocketIPs();
      if (!ips || ips.length === 0) throw err;

      return await new Promise((resolve, reject) => {
        const bodyStr = options.body || '';
        const req = https.request({
          hostname: 'apiv2.shiprocket.in',
          path: `/v1/external${endpointPath}`,
          method: options.method || 'GET',
          headers: {
            ...options.headers,
            ...(bodyStr ? { 'Content-Length': Buffer.byteLength(bodyStr) } : {})
          },
          lookup: (hostname, lookupOpts, callback) => {
            if (typeof lookupOpts === 'function') {
              callback = lookupOpts;
              lookupOpts = {};
            }
            if (lookupOpts && lookupOpts.all) {
              callback(null, ips.map(ip => ({ address: ip, family: 4 })));
            } else {
              callback(null, ips[0], 4);
            }
          }
        }, (res) => {
          let dataStr = '';
          res.on('data', chunk => dataStr += chunk);
          res.on('end', () => {
            try {
              const parsed = JSON.parse(dataStr);
              resolve({ ok: res.statusCode >= 200 && res.statusCode < 300, status: res.statusCode, data: parsed });
            } catch (e) {
              resolve({ ok: false, status: res.statusCode, data: { message: dataStr } });
            }
          });
        });

        req.on('error', reject);
        if (bodyStr) req.write(bodyStr);
        req.end();
      });
    } catch (fallbackErr) {
      console.warn('[Shiprocket] Request error:', err.message);
      return { ok: false, status: 500, error: err.message, data: { message: err.message } };
    }
  }
}

class ShiprocketService {
  constructor() {
    this.email = process.env.SHIPROCKET_EMAIL;
    this.password = process.env.SHIPROCKET_PASSWORD;
  }

  // Reload credentials from environment dynamically
  reloadCredentials() {
    this.email = process.env.SHIPROCKET_EMAIL;
    this.password = process.env.SHIPROCKET_PASSWORD;
  }

  // Obtain or return cached JWT Bearer Token (tokens are valid for 10 days / 240 hours)
  async getToken() {
    this.reloadCredentials();

    if (!this.email || !this.password) {
      return null;
    }

    // Return cached token if valid (buffer by 1 hour)
    if (cachedToken && tokenExpiresAt && Date.now() < tokenExpiresAt - 3600000) {
      return cachedToken;
    }

    try {
      const res = await requestShiprocket('/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: this.email.trim(),
          password: this.password.trim()
        })
      });

      const data = res.data;

      if (!res.ok || !data.token) {
        console.warn('[Shiprocket] Auth warning:', data.message || 'Login failed');
        return null;
      }

      cachedToken = data.token;
      // Valid for 10 days (240 hours)
      tokenExpiresAt = Date.now() + (240 * 3600 * 1000);
      console.log('[Shiprocket] API authenticated successfully. Token cached for 10 days.');
      return cachedToken;
    } catch (err) {
      console.warn('[Shiprocket] Connection error:', err.message);
      return null;
    }
  }

  // Check courier serviceability for Indian PIN codes
  async checkServiceability(pickupPostcode = '784164', deliveryPostcode = '784164', weightKg = 0.5, cod = 0, declaredValue = 0) {
    const targetPin = deliveryPostcode || '784164';
    const isCodReq = Number(cod) === 1 ? 1 : 0;
    const token = await this.getToken();
    if (!token) {
      const codFee = isCodReq ? 48 : 0;
      const waFee = 5;
      return {
        success: true,
        isAvailable: true,
        isSimulated: true,
        postcode: targetPin,
        city: 'All-India Coverage',
        state: 'Express Transit',
        estimatedDays: '3-4 Business Days',
        etd: '3-4 Days',
        codAvailable: true,
        prepaidAvailable: true,
        courier: 'Xpressbees Surface & Air Network',
        rate: Math.ceil(79 + waFee + codFee),
        couriers: [
          {
            name: 'Xpressbees Air',
            mode: 'Air Express',
            isSurface: false,
            rate: Math.ceil(149 + waFee + codFee),
            rawRate: 149 + waFee,
            freightCharge: 149,
            whatsappCharges: waFee,
            coverageCharges: 0,
            otherCharges: 0,
            entryTax: 0,
            codCharges: codFee,
            additionalCharges: waFee,
            etd: '2-3 Days',
            days: '2-3',
            cod: true,
            rating: 4.9
          },
          {
            name: 'Xpressbees Surface',
            mode: 'Surface Ground',
            isSurface: true,
            rate: Math.ceil(79 + waFee + codFee),
            rawRate: 79 + waFee,
            freightCharge: 79,
            whatsappCharges: waFee,
            coverageCharges: 0,
            otherCharges: 0,
            entryTax: 0,
            codCharges: codFee,
            additionalCharges: waFee,
            etd: '4-6 Days',
            days: '4-6',
            cod: true,
            rating: 4.7
          }
        ]
      };
    }

    try {
      const dvParam = Number(declaredValue) > 0 ? `&declared_value=${Math.round(Number(declaredValue))}` : '';
      const res = await requestShiprocket(`/courier/serviceability?pickup_postcode=${pickupPostcode}&delivery_postcode=${targetPin}&weight=${weightKg}&cod=${isCodReq}${dvParam}`, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      });

      const rawData = res.data?.data || res.data;
      const courierList = rawData?.available_courier_companies || [];

      if (res.status === 200 && courierList.length > 0) {
        const topCourier = courierList[0];
        const hasCod = courierList.some(c => c.cod === 1);

        const mappedCouriers = courierList.map(c => {
          const freightCharge = Number(c.freight_charge ?? c.rate) || 0;
          const codCharges = isCodReq ? (Number(c.cod_charges) || 0) : 0;
          const coverageCharges = Number(c.coverage_charges) || 0;
          const otherCharges = Number(c.other_charges) || 0;
          const entryTax = Number(c.entry_tax) || 0;
          const whatsappCharges = Number(c.whatsapp_charges) || 0;

          const rateVal = Number(c.rate) || 0;
          const rateWithoutCod = Math.max(0, rateVal - codCharges);
          const extraInRate = Math.max(0, rateWithoutCod - freightCharge);
          const addonSum = coverageCharges + otherCharges + entryTax;
          const uncountedAddons = Math.max(0, addonSum - extraInRate);
          const additionalCharges = Number((extraInRate + uncountedAddons + whatsappCharges).toFixed(2));
          const totalWithoutCodRaw = Number((freightCharge + additionalCharges).toFixed(2));
          const totalWithCodRaw = Number((totalWithoutCodRaw + codCharges).toFixed(2));

          return {
            id: c.courier_company_id,
            name: c.courier_name,
            mode: (c.courier_name.toLowerCase().includes('air') || c.is_surface === false) ? 'Air Express' : 'Surface Ground',
            isSurface: c.is_surface !== undefined ? Boolean(c.is_surface) : !c.courier_name.toLowerCase().includes('air'),
            rate: Math.ceil(totalWithCodRaw),
            rawRate: totalWithoutCodRaw,
            rawRateWithCod: totalWithCodRaw,
            freightCharge: Number(freightCharge.toFixed(2)),
            whatsappCharges: Number(whatsappCharges.toFixed(2)),
            coverageCharges: Number(coverageCharges.toFixed(2)),
            otherCharges: Number(otherCharges.toFixed(2)),
            entryTax: Number(entryTax.toFixed(2)),
            codCharges: Number(codCharges.toFixed(2)),
            additionalCharges,
            etd: c.etd,
            days: c.estimated_delivery_days,
            etdHours: c.etd_hours,
            cod: c.cod === 1,
            rating: c.rating || 4.5
          };
        });
        
        return {
          success: true,
          isAvailable: true,
          isLive: true,
          postcode: targetPin,
          city: topCourier.city || 'Hub Location',
          state: topCourier.state || 'India',
          estimatedDays: `${topCourier.estimated_delivery_days || 3} Days`,
          etd: topCourier.etd || '3-4 Days',
          codAvailable: hasCod,
          prepaidAvailable: true,
          courier: topCourier.courier_name,
          rate: mappedCouriers[0]?.rate || Math.ceil(Number(topCourier.rate) || 0),
          totalCouriersCount: courierList.length,
          couriers: mappedCouriers
        };
      }

      return {
        success: false,
        isAvailable: false,
        postcode: targetPin,
        message: rawData?.message || 'Delivery currently unavailable for this PIN code.'
      };
    } catch (err) {
      return { 
        success: false, 
        isAvailable: false, 
        postcode: targetPin, 
        error: err.message 
      };
    }
  }

  // Track live package by AWB Number
  async trackByAWB(awbNumber) {
    const token = await this.getToken();
    if (!token) {
      return null;
    }

    try {
      const res = await requestShiprocket(`/courier/track/awb/${encodeURIComponent(awbNumber)}`, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      });

      return res.data;
    } catch (err) {
      console.warn('Shiprocket tracking error:', err.message);
      return null;
    }
  }

  // Fetch real courier & AWB assignment from Shiprocket for an order
  async getShipmentAssignment({ orderId, shiprocketOrderId, trackingNumber }) {
    const token = await this.getToken();
    if (!token) return null;

    let awbCode = '';
    let courierName = '';
    let srStatus = '';
    let srOrderStatus = '';
    let shipmentId = '';
    let srOrderId = shiprocketOrderId ? String(shiprocketOrderId) : '';
    let etd = '';
    let currentLocation = '';
    let currentActivity = '';
    let lastScanAt = '';
    let trackUrl = '';
    let origin = '';
    let destination = '';
    let pickupScheduledDate = '';
    let pickedAt = '';
    let deliveredAt = '';
    let scans = [];

    const extractTrackingDetails = (td) => {
      if (!td || typeof td !== 'object') return;
      const tracks = Array.isArray(td.shipment_track) ? td.shipment_track : [];
      const firstTrack = tracks[0] || {};
      if (!awbCode && firstTrack.awb_code) awbCode = String(firstTrack.awb_code).trim();
      if (!courierName && firstTrack.courier_name) courierName = String(firstTrack.courier_name).trim();
      if (firstTrack.current_status) srStatus = String(firstTrack.current_status).trim();
      if (td.etd) etd = String(td.etd).trim();
      if (td.track_url) trackUrl = String(td.track_url).trim();
      if (firstTrack.origin) origin = String(firstTrack.origin).trim();
      if (firstTrack.destination) destination = String(firstTrack.destination).trim();
      if (!pickedAt && firstTrack.pickup_date) pickedAt = String(firstTrack.pickup_date).trim();
      if (!deliveredAt && firstTrack.delivered_date) deliveredAt = String(firstTrack.delivered_date).trim();

      const rawActivities = Array.isArray(td.shipment_track_activities)
        ? td.shipment_track_activities
        : [];
      if (rawActivities.length > 0) {
        const mapped = rawActivities
          .filter((act) => act && (act.activity || act.status || act['sr-status-label'] || act.location))
          .slice(0, 15)
          .map((act) => ({
            date: String(act.date || '').trim(),
            status: String(act.status || act['sr-status-label'] || '').trim(),
            activity: String(act.activity || act['sr-status-label'] || act.status || '').trim(),
            location: String(act.location || '').trim()
          }));
        if (mapped.length > 0) {
          scans = mapped;
          const latest = mapped[0];
          if (latest.location) currentLocation = latest.location;
          if (latest.activity) currentActivity = latest.activity;
          if (latest.date) lastScanAt = latest.date;
        }
      }

      if (!currentLocation && firstTrack.current_location) {
        currentLocation = String(firstTrack.current_location).trim();
      }
      if (!currentActivity && firstTrack.current_status) {
        currentActivity = String(firstTrack.current_status).trim();
      }
      if (!lastScanAt && firstTrack.updated_time_stamp) {
        lastScanAt = String(firstTrack.updated_time_stamp).trim();
      }
    };

    // 1. Query /orders/show/:srOrderId if we have Shiprocket Order ID
    if (srOrderId) {
      try {
        const res = await requestShiprocket(`/orders/show/${encodeURIComponent(srOrderId)}`, {
          headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json'
          }
        });
        const orderData = res.data?.data;
        if (orderData) {
          if (orderData.status) {
            srOrderStatus = String(orderData.status).trim();
            srStatus = srOrderStatus;
          }
          if (orderData.pickup_scheduled_date) {
            pickupScheduledDate = String(orderData.pickup_scheduled_date).trim();
          }
          const rawShipments = Array.isArray(orderData.shipments)
            ? orderData.shipments
            : orderData.shipments
              ? [orderData.shipments]
              : [];
          const activeShip = rawShipments.find(s => s && (s.awb || s.awb_code || s.courier || s.courier_name)) || rawShipments[0];
          if (activeShip) {
            shipmentId = String(activeShip.id || activeShip.shipment_id || shipmentId || '');
            awbCode = String(activeShip.awb || activeShip.awb_code || '').trim();
            courierName = String(activeShip.courier_name || activeShip.courier || '').trim();
            if (activeShip.status) srStatus = String(activeShip.status).trim();
            if (activeShip.etd) etd = String(activeShip.etd).trim();
            if (!pickupScheduledDate && (activeShip.pickup_scheduled_date || activeShip.pickup_generated_date)) {
              pickupScheduledDate = String(activeShip.pickup_scheduled_date || activeShip.pickup_generated_date).trim();
            }
            if (!pickedAt && activeShip.shipped_date) pickedAt = String(activeShip.shipped_date).trim();
            if (!deliveredAt && activeShip.delivered_date) deliveredAt = String(activeShip.delivered_date).trim();
          }
        }
      } catch (err) {
        console.warn('[Shiprocket] /orders/show lookup warning:', err.message);
      }
    }

    // 2. Fallback / enrich from /courier/track?order_id=...
    if (orderId) {
      try {
        const trackRes = await this.trackByOrderId(orderId);
        const root = Array.isArray(trackRes) ? trackRes[0] : trackRes;
        const td = root?.tracking_data || root?.[orderId]?.tracking_data;
        extractTrackingDetails(td);
      } catch (_) {}
    }

    // 3. Also enrich live transit checkpoints from /courier/track/awb/:awb when real AWB exists
    const candidateAwb = awbCode || (trackingNumber && !/^TRK-.*-IN$/i.test(trackingNumber) && !/^AWB-BGC-/i.test(trackingNumber) ? trackingNumber : '');
    if (candidateAwb) {
      try {
        const awbRes = await this.trackByAWB(candidateAwb);
        extractTrackingDetails(awbRes?.tracking_data);
      } catch (_) {}
    }

    const combinedStatus = `${srOrderStatus} ${srStatus} ${currentActivity}`.trim();
    const isPrePickupStatus =
      /pickup\s*(generated|scheduled|queued|pending)|awb\s*assigned|ready\s*to\s*ship|\bnew\b|manifest\s*generated/i.test(combinedStatus) &&
      !/picked\s*up|shipped|in\s*transit|out\s*for\s*delivery|delivered/i.test(combinedStatus);
    const pickedUp = Boolean(
      scans.length > 0 ||
      pickedAt ||
      deliveredAt ||
      (/picked\s*up|shipped|in\s*transit|dispatched|out\s*for\s*delivery|reached|delivered/i.test(combinedStatus) && !isPrePickupStatus)
    );

    if (!pickedUp) {
      // Never show the customer's destination city when the package is still awaiting pickup
      currentLocation = '';
      if (!currentActivity && srOrderStatus) {
        currentActivity = srOrderStatus;
      }
    } else if (!currentLocation && (deliveredAt || /delivered/i.test(combinedStatus)) && destination) {
      currentLocation = destination;
    }

    if (!awbCode && !courierName && !srStatus && !shipmentId && scans.length === 0 && !pickupScheduledDate) return null;
    return {
      shiprocketOrderId: srOrderId,
      shiprocketShipmentId: shipmentId,
      awbCode,
      courierName,
      shiprocketStatus: srStatus || srOrderStatus,
      etd,
      pickupScheduledDate,
      pickedAt,
      deliveredAt,
      pickedUp,
      currentLocation,
      currentActivity,
      lastScanAt,
      trackUrl,
      origin,
      destination,
      scans
    };
  }

  // Track by Order ID or Shipment ID
  async trackByOrderId(orderId) {
    const token = await this.getToken();
    if (!token) {
      return null;
    }

    try {
      const res = await requestShiprocket(`/courier/track?order_id=${encodeURIComponent(orderId)}`, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      });

      return res.data;
    } catch (err) {
      return null;
    }
  }

  // Fetch all configured pickup locations from Shiprocket account (cached 10m unless forceRefresh=true)
  async getPickupLocations({ forceRefresh = false } = {}) {
    if (!forceRefresh && cachedPickupInfo && Array.isArray(cachedPickupInfo.list) && pickupCachedAt && Date.now() < pickupCachedAt + 600000) {
      return cachedPickupInfo.list;
    }
    const token = await this.getToken();
    const fallbackList = [
      {
        id: 'default-home',
        pickupLocation: 'Home',
        pinCode: '784164',
        address: 'Narayanpur, college par tiniyali, maa deuta Bhawan',
        address2: 'Madhabodev University',
        city: 'Lakhimpur',
        state: 'Assam',
        country: 'India',
        name: 'Tanaya Buragohain',
        phone: '6002839514',
        email: '',
        isPrimary: true
      }
    ];
    if (!token) {
      return fallbackList;
    }
    try {
      const res = await requestShiprocket('/settings/company/pickup', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const addrs = Array.isArray(res.data?.data?.shipping_address) ? res.data.data.shipping_address : [];
      if (addrs.length > 0) {
        const mapped = addrs
          .map((a) => ({
            id: a.id,
            pickupLocation: String(a.pickup_location || 'Home').trim(),
            pinCode: String(a.pin_code || '784164').replace(/[^0-9]/g, '').slice(0, 6) || '784164',
            address: String(a.address || '').trim(),
            address2: String(a.address_2 || '').trim(),
            city: String(a.city || '').trim(),
            state: String(a.state || '').trim(),
            country: String(a.country || 'India').trim(),
            name: String(a.name || '').trim(),
            phone: String(a.phone || '').trim(),
            email: String(a.email || '').trim(),
            isPrimary: Number(a.is_primary_location) === 1,
            status: a.status
          }))
          .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary));

        const primary = mapped.find((p) => p.isPrimary) || mapped[0];
        cachedPickupInfo = {
          pickupLocation: primary.pickupLocation || 'Home',
          pinCode: primary.pinCode || '784164',
          city: primary.city || 'Lakhimpur',
          state: primary.state || 'Assam',
          list: mapped
        };
        pickupCachedAt = Date.now();
        return mapped;
      }
    } catch (e) {}
    return fallbackList;
  }

  // Get active primary pickup location info (nickname & pincode) from Shiprocket account (cached 10m)
  async getPrimaryPickupInfo() {
    const list = await this.getPickupLocations();
    const primary = (Array.isArray(list) && (list.find((p) => p.isPrimary) || list[0])) || null;
    if (primary) {
      return {
        pickupLocation: primary.pickupLocation || 'Home',
        pinCode: primary.pinCode || '784164',
        city: primary.city || 'Lakhimpur',
        state: primary.state || 'Assam'
      };
    }
    return { pickupLocation: 'Home', pinCode: '784164', city: 'Lakhimpur', state: 'Assam' };
  }

  // Get active pickup location nickname from Shiprocket account
  async getPrimaryPickupLocation() {
    const info = await this.getPrimaryPickupInfo();
    return info.pickupLocation || 'Primary';
  }

  // Get active primary pickup PIN code from Shiprocket account
  async getPrimaryPickupPincode() {
    const info = await this.getPrimaryPickupInfo();
    return info.pinCode || '784164';
  }

  // Create an order in Shiprocket
  async createShipmentOrder(orderDoc, options = {}) {
    const token = await this.getToken();
    if (!token) {
      return { simulated: true, message: 'Shiprocket offline fallback: local waybill generated' };
    }

    try {
      const requestedPickup = String(options?.pickupLocation || orderDoc?.shiprocketPickupLocation || '').trim();
      let pickupLocation = requestedPickup;
      if (!pickupLocation) {
        pickupLocation = await this.getPrimaryPickupLocation();
      } else {
        const list = await this.getPickupLocations();
        const matched = list.find((p) => p.pickupLocation.toLowerCase() === requestedPickup.toLowerCase());
        if (matched) {
          pickupLocation = matched.pickupLocation;
        }
      }
      const rawName = orderDoc.shippingAddress?.recipientName || 'Customer';
      const nameParts = rawName.trim().split(/\s+/);
      const firstName = nameParts[0] || 'Customer';
      const lastName = nameParts.slice(1).join(' ') || '.';
      const rawPhone = String(orderDoc.shippingAddress?.phone || '').replace(/[^0-9]/g, '');
      const cleanPhone = rawPhone.length >= 10 ? rawPhone.slice(-10) : '9876543210';
      const now = new Date();
      const orderDateFormatted = now.toISOString().replace('T', ' ').slice(0, 16);

      const itemsList = (orderDoc.items && orderDoc.items.length > 0)
        ? orderDoc.items
        : [{ name: 'Handcrafted Crochet Piece', price: orderDoc.total || 499, quantity: 1 }];

      const isCod = String(orderDoc.paymentMethod || '').toLowerCase().includes('cod');

      // Shiprocket calculates invoice total: Total = sub_total + shipping_charges - total_discount
      // Therefore, sub_total MUST represent the merchandise items value ONLY (not grand total).
      // Passing grand total as sub_total caused shipping to be billed twice!
      const itemsMerchandiseTotal = itemsList.reduce(
        (sum, it) => sum + (Math.max(1, Number(it.price || 1)) * Number(it.quantity || 1)),
        0
      );
      const pureSubtotal = itemsMerchandiseTotal > 0
        ? itemsMerchandiseTotal
        : (orderDoc.subtotal ? Number(orderDoc.subtotal) : Math.max(1, Number(orderDoc.total || 0) - Number(orderDoc.shippingCost || 0)));

      const payload = {
        order_id: String(orderDoc.orderId),
        order_date: orderDateFormatted,
        pickup_location: pickupLocation,
        channel_id: '',
        comment: 'BabyyGurll Artisanal Handcrafted Crochet',
        billing_customer_name: firstName,
        billing_last_name: lastName,
        billing_address: (orderDoc.shippingAddress?.street || 'Delivery Address').trim(),
        billing_city: (orderDoc.shippingAddress?.city || 'Sibsagar').trim(),
        billing_pincode: String(orderDoc.shippingAddress?.zip || '785670').trim(),
        billing_state: (orderDoc.shippingAddress?.state || 'Assam').trim(),
        billing_country: 'India',
        billing_email: orderDoc.userEmail || 'hello@babyygurll.in',
        billing_phone: cleanPhone,
        shipping_is_billing: true,
        order_items: itemsList.map((it, idx) => ({
          name: (it.name || 'Crochet Item').substring(0, 50),
          sku: String(it.id || it._id || `BG-SKU-${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, '') || `BG-SKU-${idx + 1}`,
          units: Number(it.quantity || 1),
          selling_price: Math.max(1, Number(it.price || 1)),
          discount: 0,
          tax: 0,
          hsn: 65050090
        })),
        payment_method: isCod ? 'COD' : 'Prepaid',
        shipping_charges: Number(orderDoc.shippingCost || 0),
        giftwrap_charges: 0,
        transaction_charges: 0,
        total_discount: Number(orderDoc.discount || 0),
        sub_total: pureSubtotal,
        length: 15,
        breadth: 15,
        height: 10,
        weight: 0.4
      };

      const res = await requestShiprocket('/orders/create/adhoc', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      });

      console.log(`[Shiprocket] Auto-created adhoc order #${orderDoc.orderId}: status ${res.status}`, res.data?.order_id ? `SUCCESS (SR #${res.data.order_id}, Shipment #${res.data.shipment_id})` : (res.data?.message || JSON.stringify(res.data)));
      return res.data;
    } catch (err) {
      console.warn('Shiprocket order creation error:', err.message);
      return { error: err.message };
    }
  }
}

module.exports = new ShiprocketService();
