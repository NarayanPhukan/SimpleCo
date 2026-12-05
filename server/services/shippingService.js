// Automated Shipping Calculation Service with Geographical Distance & Delivery Partner Rates
// Calculates Haversine distance in km from store origin to customer delivery PIN code,
// runs against live Shiprocket delivery partner API (Blue Dart, Delhivery, DTDC, etc.),
// and falls back to distance-based courier partner slabs.

const mongoose = require('mongoose');
const shiprocketService = require('./shiprocketService');
const StoreSetting = require('../models/StoreSetting');

// Indian 2-digit PIN Code prefix geographical centroids (lat/lon)
// Covers all 9 postal zones & 28 states / 8 UTs across India
const INDIA_PIN_CENTROIDS = {
  // Zone 1: Northern (Delhi, Haryana, Punjab, Himachal Pradesh, J&K, Ladakh, Chandigarh)
  '11': { name: 'Delhi NCR', state: 'Delhi', lat: 28.6139, lon: 77.2090 },
  '12': { name: 'Gurugram / Faridabad / South Haryana', state: 'Haryana', lat: 28.4595, lon: 77.0266 },
  '13': { name: 'Karnal / Ambala / North Haryana', state: 'Haryana', lat: 30.1500, lon: 76.9000 },
  '14': { name: 'Ludhiana / Jalandhar / East Punjab', state: 'Punjab', lat: 30.9010, lon: 75.8573 },
  '15': { name: 'Bathinda / Ferozepur / West Punjab', state: 'Punjab', lat: 30.2110, lon: 74.9455 },
  '16': { name: 'Chandigarh / Mohali / Panchkula', state: 'Chandigarh', lat: 30.7333, lon: 76.7794 },
  '17': { name: 'Shimla / Dharamshala', state: 'Himachal Pradesh', lat: 31.1048, lon: 77.1734 },
  '18': { name: 'Jammu Region', state: 'Jammu and Kashmir', lat: 32.7266, lon: 74.8570 },
  '19': { name: 'Srinagar / Kashmir Valley', state: 'Jammu and Kashmir', lat: 34.0837, lon: 74.7973 },

  // Zone 2: Northern 2 (Uttar Pradesh & Uttarakhand)
  '20': { name: 'Noida / Ghaziabad / West UP', state: 'Uttar Pradesh', lat: 28.5355, lon: 77.3910 },
  '21': { name: 'Kanpur / Fatehpur', state: 'Uttar Pradesh', lat: 26.4499, lon: 80.3319 },
  '22': { name: 'Lucknow / Barabanki', state: 'Uttar Pradesh', lat: 26.8467, lon: 80.9462 },
  '23': { name: 'Varanasi / Mirzapur', state: 'Uttar Pradesh', lat: 25.3176, lon: 82.9739 },
  '24': { name: 'Dehradun / Haridwar / Garhwal', state: 'Uttarakhand', lat: 30.3165, lon: 78.0322 },
  '25': { name: 'Meerut / Muzaffarnagar', state: 'Uttar Pradesh', lat: 28.9845, lon: 77.7064 },
  '26': { name: 'Bareilly / Nainital / Kumaon', state: 'Uttarakhand', lat: 28.9667, lon: 79.5167 },
  '27': { name: 'Gorakhpur / Basti', state: 'Uttar Pradesh', lat: 26.7606, lon: 83.3732 },
  '28': { name: 'Jhansi / Bundelkhand', state: 'Uttar Pradesh', lat: 25.4484, lon: 78.5685 },

  // Zone 3: Western 1 (Rajasthan, Gujarat, Daman, Diu, Dadra & Nagar Haveli)
  '30': { name: 'Jaipur', state: 'Rajasthan', lat: 26.9124, lon: 75.7873 },
  '31': { name: 'Udaipur / South Rajasthan', state: 'Rajasthan', lat: 24.5854, lon: 73.7125 },
  '32': { name: 'Kota / Sawai Madhopur', state: 'Rajasthan', lat: 25.2138, lon: 75.8648 },
  '33': { name: 'Bikaner / Sri Ganganagar', state: 'Rajasthan', lat: 28.0229, lon: 73.3119 },
  '34': { name: 'Jodhpur / Jaisalmer', state: 'Rajasthan', lat: 26.2389, lon: 73.0243 },
  '36': { name: 'Rajkot / Saurashtra', state: 'Gujarat', lat: 22.3039, lon: 70.8022 },
  '37': { name: 'Kutch / Bhuj / Gandhidham', state: 'Gujarat', lat: 23.2420, lon: 69.6669 },
  '38': { name: 'Ahmedabad / Gandhinagar', state: 'Gujarat', lat: 23.0225, lon: 72.5714 },
  '39': { name: 'Surat / Vadodara / South Gujarat', state: 'Gujarat', lat: 21.1702, lon: 72.8311 },

  // Zone 4: Western 2 (Maharashtra, Goa, Madhya Pradesh, Chhattisgarh)
  '40': { name: 'Mumbai / Thane / Navi Mumbai', state: 'Maharashtra', lat: 19.0760, lon: 72.8777 },
  '41': { name: 'Pune / Kolhapur / Solapur', state: 'Maharashtra', lat: 18.5204, lon: 73.8567 },
  '42': { name: 'Nashik / Dhule / Jalgaon', state: 'Maharashtra', lat: 19.9975, lon: 73.7898 },
  '43': { name: 'Aurangabad / Nanded / Marathwada', state: 'Maharashtra', lat: 19.8762, lon: 75.3433 },
  '44': { name: 'Nagpur / Amravati / Vidarbha', state: 'Maharashtra', lat: 21.1458, lon: 79.0882 },
  '45': { name: 'Indore / Ujjain / Malwa', state: 'Madhya Pradesh', lat: 22.7196, lon: 75.8577 },
  '46': { name: 'Bhopal / Hoshangabad', state: 'Madhya Pradesh', lat: 23.2599, lon: 77.4126 },
  '47': { name: 'Gwalior / Morena / Chambal', state: 'Madhya Pradesh', lat: 26.2183, lon: 78.1828 },
  '48': { name: 'Jabalpur / Rewa / Mahakoshal', state: 'Madhya Pradesh', lat: 23.1815, lon: 79.9864 },
  '49': { name: 'Raipur / Bilaspur', state: 'Chhattisgarh', lat: 21.2514, lon: 81.6296 },

  // Zone 5: Southern 1 (Andhra Pradesh, Telangana, Karnataka)
  '50': { name: 'Hyderabad / Secunderabad', state: 'Telangana', lat: 17.3850, lon: 78.4867 },
  '51': { name: 'Tirupati / Kadapa / Rayalaseema', state: 'Andhra Pradesh', lat: 13.6288, lon: 79.4192 },
  '52': { name: 'Vijayawada / Guntur / Coastal AP', state: 'Andhra Pradesh', lat: 16.5062, lon: 80.6480 },
  '53': { name: 'Visakhapatnam / Vizianagaram', state: 'Andhra Pradesh', lat: 17.6868, lon: 83.2185 },
  '56': { name: 'Bengaluru / Bangalore Urban', state: 'Karnataka', lat: 12.9716, lon: 77.5946 },
  '57': { name: 'Mysuru / Mangaluru / Coastal Karnataka', state: 'Karnataka', lat: 12.2958, lon: 76.6394 },
  '58': { name: 'Hubballi-Dharwad / North Karnataka', state: 'Karnataka', lat: 15.3647, lon: 75.1240 },
  '59': { name: 'Belagavi / Karwar / Western Karnataka', state: 'Karnataka', lat: 15.8497, lon: 74.4977 },

  // Zone 6: Southern 2 (Tamil Nadu, Kerala, Lakshadweep, Puducherry)
  '60': { name: 'Chennai / Kanchipuram', state: 'Tamil Nadu', lat: 13.0827, lon: 80.2707 },
  '61': { name: 'Tiruchirappalli / Thanjavur / Central TN', state: 'Tamil Nadu', lat: 10.7905, lon: 78.7047 },
  '62': { name: 'Madurai / Tirunelveli / South TN', state: 'Tamil Nadu', lat: 9.9252, lon: 78.1198 },
  '63': { name: 'Salem / Vellore / North TN', state: 'Tamil Nadu', lat: 12.9165, lon: 79.1325 },
  '64': { name: 'Coimbatore / Tiruppur / Nilgiris', state: 'Tamil Nadu', lat: 11.0168, lon: 76.9558 },
  '67': { name: 'Kozhikode / Kannur / North Kerala', state: 'Kerala', lat: 11.2588, lon: 75.7804 },
  '68': { name: 'Kochi / Ernakulam / Central Kerala', state: 'Kerala', lat: 9.9312, lon: 76.2673 },
  '69': { name: 'Thiruvananthapuram / Kollam', state: 'Kerala', lat: 8.5241, lon: 76.9366 },

  // Zone 7: Eastern 1 (West Bengal, Odisha, Assam, Northeast, Andaman)
  '70': { name: 'Kolkata Metropolitan', state: 'West Bengal', lat: 22.5726, lon: 88.3639 },
  '71': { name: 'Howrah / Hooghly', state: 'West Bengal', lat: 22.5958, lon: 88.2636 },
  '72': { name: 'Medinipur / Haldia / South Bengal', state: 'West Bengal', lat: 22.4257, lon: 87.3199 },
  '73': { name: 'Siliguri / Darjeeling / North Bengal', state: 'West Bengal', lat: 26.7271, lon: 88.3953 },
  '74': { name: 'Malda / Murshidabad', state: 'West Bengal', lat: 24.1800, lon: 88.2700 },
  '75': { name: 'Bhubaneswar / Cuttack / Puri', state: 'Odisha', lat: 20.2961, lon: 85.8245 },
  '76': { name: 'Berhampur / South Odisha', state: 'Odisha', lat: 19.3149, lon: 84.7941 },
  '77': { name: 'Rourkela / Sambalpur / West Odisha', state: 'Odisha', lat: 22.2604, lon: 84.8536 },
  '78': { name: 'Assam (North Lakhimpur / Guwahati / Valley)', state: 'Assam', lat: 27.2364, lon: 94.1037 },
  '79': { name: 'Shillong / Imphal / Agartala / Northeast', state: 'Meghalaya', lat: 25.5788, lon: 91.8933 },

  // Zone 8: Eastern 2 (Bihar & Jharkhand)
  '80': { name: 'Patna', state: 'Bihar', lat: 25.5941, lon: 85.1376 },
  '81': { name: 'Gaya / Nalanda / South Bihar', state: 'Bihar', lat: 24.7914, lon: 85.0002 },
  '82': { name: 'Ranchi / Hazaribagh', state: 'Jharkhand', lat: 23.3441, lon: 85.3096 },
  '83': { name: 'Jamshedpur / Dhanbad / Bokaro', state: 'Jharkhand', lat: 22.8046, lon: 86.2029 },
  '84': { name: 'Muzaffarpur / Darbhanga / North Bihar', state: 'Bihar', lat: 26.1209, lon: 85.3647 },
  '85': { name: 'Bhagalpur / Purnia / East Bihar', state: 'Bihar', lat: 25.2425, lon: 86.9842 }
};

// 3-Digit Postal District Granularity for Key Regions & Northeast
const INDIA_3DIGIT_CENTROIDS = {
  '787': { name: 'North Lakhimpur / Dhemaji', state: 'Assam', lat: 27.2364, lon: 94.1037 },
  '781': { name: 'Guwahati / Kamrup', state: 'Assam', lat: 26.1445, lon: 91.7362 },
  '786': { name: 'Dibrugarh / Tinsukia', state: 'Assam', lat: 27.4728, lon: 94.9120 },
  '785': { name: 'Jorhat / Sibsagar / Golaghat', state: 'Assam', lat: 26.7509, lon: 94.2037 },
  '784': { name: 'Tezpur / Sonitpur', state: 'Assam', lat: 26.6528, lon: 92.7926 },
  '788': { name: 'Silchar / Cachar / Barak Valley', state: 'Assam', lat: 24.8333, lon: 92.7789 },
  '782': { name: 'Nagaon / Morigaon', state: 'Assam', lat: 26.3464, lon: 92.6840 },
  '783': { name: 'Goalpara / Dhubri / Bongaigaon', state: 'Assam', lat: 26.1800, lon: 90.6200 },
  '793': { name: 'Shillong / Khasi Hills', state: 'Meghalaya', lat: 25.5788, lon: 91.8933 },
  '797': { name: 'Dimapur / Kohima', state: 'Nagaland', lat: 25.9068, lon: 93.7271 },
  '795': { name: 'Imphal', state: 'Manipur', lat: 24.8170, lon: 93.9368 },
  '799': { name: 'Agartala', state: 'Tripura', lat: 23.8315, lon: 91.2868 },
  '791': { name: 'Itanagar', state: 'Arunachal Pradesh', lat: 27.0844, lon: 93.6053 },
  '796': { name: 'Aizawl', state: 'Mizoram', lat: 23.7271, lon: 92.7176 },
  '400': { name: 'Mumbai City / Suburbs', state: 'Maharashtra', lat: 19.0760, lon: 72.8777 },
  '110': { name: 'New Delhi / Central Delhi', state: 'Delhi NCR', lat: 28.6139, lon: 77.2090 },
  '560': { name: 'Bengaluru Urban', state: 'Karnataka', lat: 12.9716, lon: 77.5946 },
  '600': { name: 'Chennai City', state: 'Tamil Nadu', lat: 13.0827, lon: 80.2707 },
  '700': { name: 'Kolkata Central', state: 'West Bengal', lat: 22.5726, lon: 88.3639 },
  '500': { name: 'Hyderabad Metro', state: 'Telangana', lat: 17.3850, lon: 78.4867 }
};

// Default Store Origin Centroid: Narayanpur / Lakhimpur, Assam (784164)
const DEFAULT_ORIGIN_PINCODE = '784164';

/**
 * Calculates Haversine distance in kilometers between two lat/lon coordinates
 */
function calculateHaversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371; // Earth radius in km
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

/**
 * Get geographic centroid for any 6-digit Indian PIN code
 */
function getPinCentroid(pincode) {
  const clean = String(pincode || '').replace(/[^0-9]/g, '').slice(0, 6);
  if (clean.length < 2) return null;

  if (clean === '784164') {
    return { name: 'Narayanpur / Lakhimpur', state: 'Assam', lat: 26.9687, lon: 93.8721 };
  }

  // Check 3-digit postal district granularity first
  if (clean.length >= 3) {
    const prefix3 = clean.slice(0, 3);
    if (INDIA_3DIGIT_CENTROIDS[prefix3]) {
      return INDIA_3DIGIT_CENTROIDS[prefix3];
    }
  }

  const prefix2 = clean.slice(0, 2);
  if (INDIA_PIN_CENTROIDS[prefix2]) {
    return INDIA_PIN_CENTROIDS[prefix2];
  }

  // Fallback zone centroid based on the first digit
  const firstDigit = clean[0];
  const zoneFallbacks = {
    '1': { name: 'North India Zone', state: 'Delhi NCR', lat: 28.6139, lon: 77.2090 },
    '2': { name: 'UP / Uttarakhand Zone', state: 'Uttar Pradesh', lat: 26.8467, lon: 80.9462 },
    '3': { name: 'West Zone (Rajasthan/Gujarat)', state: 'Rajasthan', lat: 26.9124, lon: 75.7873 },
    '4': { name: 'West Zone (Maharashtra/MP)', state: 'Maharashtra', lat: 19.0760, lon: 72.8777 },
    '5': { name: 'South Zone 1 (AP/Telangana/Karnataka)', state: 'Karnataka', lat: 12.9716, lon: 77.5946 },
    '6': { name: 'South Zone 2 (TN/Kerala)', state: 'Tamil Nadu', lat: 13.0827, lon: 80.2707 },
    '7': { name: 'East / Northeast Zone', state: 'Assam', lat: 27.2364, lon: 94.1037 },
    '8': { name: 'East Zone 2 (Bihar/Jharkhand)', state: 'Bihar', lat: 25.5941, lon: 85.1376 },
    '9': { name: 'Army Post Zone', state: 'India', lat: 28.6139, lon: 77.2090 }
  };

  return zoneFallbacks[firstDigit] || INDIA_3DIGIT_CENTROIDS['787'];
}

/**
 * Detect geographical distance in km between two Indian PIN codes
 */
function calculateDistanceBetweenPins(originPin, destPin) {
  const cleanOrigin = String(originPin || DEFAULT_ORIGIN_PINCODE).replace(/[^0-9]/g, '');
  const cleanDest = String(destPin || '').replace(/[^0-9]/g, '');

  const c1 = getPinCentroid(cleanOrigin) || INDIA_3DIGIT_CENTROIDS['787'];
  const c2 = getPinCentroid(cleanDest) || INDIA_PIN_CENTROIDS['11'];

  // Exact same pincode -> local delivery (< 5 km)
  if (cleanOrigin.length === 6 && cleanDest.length === 6 && cleanOrigin === cleanDest) {
    return {
      distanceKm: 5,
      zone: 'Local Neighborhood',
      isLocal: true,
      origin: c1,
      destination: c2
    };
  }

  // Same 3-digit sorting district -> intra-city / local district (~18 km)
  if (cleanOrigin.length >= 3 && cleanDest.length >= 3 && cleanOrigin.slice(0, 3) === cleanDest.slice(0, 3)) {
    return {
      distanceKm: 18,
      zone: 'Intra-District / Local',
      isLocal: true,
      origin: c1,
      destination: c2
    };
  }

  const rawKm = calculateHaversineKm(c1.lat, c1.lon, c2.lat, c2.lon);
  // Add 15% road curvature & routing buffer for realistic surface transit distance
  const routeDistanceKm = Math.max(12, Math.round(rawKm * 1.15));

  let zone = 'National Zone';
  if (routeDistanceKm <= 50) zone = 'Local / Same District';
  else if (routeDistanceKm <= 350) zone = 'Regional / Intra-State (Assam & NE)';
  else if (routeDistanceKm <= 1000) zone = 'East India / Inter-State';
  else if (routeDistanceKm <= 2200) zone = 'National Long Distance';
  else zone = 'Special / Far National';

  return {
    distanceKm: routeDistanceKm,
    zone,
    isLocal: routeDistanceKm <= 50,
    origin: c1,
    destination: c2
  };
}

/**
 * Always round shipping rate UP to the next whole rupee (e.g. 123.98 -> 124, 123.01 -> 124)
 */
function ceilRate(val) {
  const num = Number(val);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.ceil(num);
}

/**
 * Compute a clean Expected Delivery Date string (e.g. "Thu, 10 Dec 2026")
 */
function computeExpectedDeliveryDate(etd, days, fallbackDays = 4) {
  // Check if Shiprocket returned an explicit calendar date (e.g. "Dec 11, 2026" or "2026-12-11")
  if (etd && typeof etd === 'string') {
    const lower = etd.toLowerCase();
    if (!lower.includes('day') && !lower.includes('dispatch')) {
      const parsed = new Date(etd);
      if (!Number.isNaN(parsed.getTime()) && parsed.getTime() > Date.now() - 86400000) {
        return parsed.toLocaleDateString('en-IN', {
          timeZone: 'Asia/Kolkata',
          weekday: 'short',
          day: 'numeric',
          month: 'short',
          year: 'numeric'
        });
      }
    }
  }

  // Extract transit days (e.g. "4-5" -> 5, "3" -> 3)
  let transitDays = fallbackDays;
  const daysStr = String(days || etd || '');
  const matches = daysStr.match(/\d+/g);
  if (matches && matches.length > 0) {
    const nums = matches.map(Number).filter(n => n > 0 && n <= 30);
    if (nums.length > 0) {
      transitDays = Math.max(...nums);
    }
  }

  const targetDate = new Date(Date.now() + transitDays * 24 * 60 * 60 * 1000);
  return targetDate.toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
}

/**
 * Strictly match Xpressbees Surface (Normal) or Xpressbees Air (Fastest) from Shiprocket courier list.
 * Never returns Blue Dart, Delhivery, Ekart, or other non-Xpressbees couriers.
 */
function pickCourierFromList(couriers, isExpress) {
  if (!Array.isArray(couriers) || couriers.length === 0) return null;

  const byLowestRate = (a, b) => (Number(a.rawRate ?? a.rate) || 0) - (Number(b.rawRate ?? b.rate) || 0);
  const xpressbeesOnly = couriers.filter(c => String(c.name || '').toLowerCase().includes('xpressbees'));
  if (xpressbeesOnly.length === 0) return null;

  if (isExpress) {
    // Priority 1: Explicit Xpressbees Air
    const xbAir = xpressbeesOnly.filter(c => String(c.name || '').toLowerCase().includes('air')).sort(byLowestRate);
    if (xbAir.length > 0) return xbAir[0];

    // Priority 2: Xpressbees non-surface / Air Express
    const xbExpress = xpressbeesOnly.filter(c => {
      const m = String(c.mode || '').toLowerCase();
      return c.isSurface === false || m.includes('air');
    }).sort(byLowestRate);
    if (xbExpress.length > 0) return xbExpress[0];

    return null;
  }

  // Normal / Standard -> Priority 1: Explicit Xpressbees Surface
  const xbSurface = xpressbeesOnly.filter(c => String(c.name || '').toLowerCase().includes('surface')).sort(byLowestRate);
  if (xbSurface.length > 0) return xbSurface[0];

  // Priority 2: Xpressbees Ground / Surface (non-air)
  const xbGround = xpressbeesOnly.filter(c => !String(c.name || '').toLowerCase().includes('air')).sort(byLowestRate);
  if (xbGround.length > 0) return xbGround[0];

  return null;
}

/**
 * Fallback courier partner distance pricing matrix
 * Normal -> Xpressbees Surface | Fastest -> Xpressbees Air
 */
function getFallbackPartnerRate(distanceKm, method = 'standard') {
  const m = String(method || 'standard').toLowerCase();
  const isExpress = m === 'express' || m === 'fastest';

  if (isExpress) {
    if (distanceKm <= 50) {
      return {
        partner: 'Xpressbees Air',
        mode: 'Air Express',
        rate: 89,
        estimatedDays: '1-2 Days',
        daysNumeric: 2,
        rating: 4.9
      };
    } else if (distanceKm <= 300) {
      return {
        partner: 'Xpressbees Air',
        mode: 'Air Express',
        rate: 119,
        estimatedDays: '1-2 Days',
        daysNumeric: 2,
        rating: 4.8
      };
    } else if (distanceKm <= 1000) {
      return {
        partner: 'Xpressbees Air',
        mode: 'Air Express',
        rate: 139,
        estimatedDays: '2 Days',
        daysNumeric: 2,
        rating: 4.8
      };
    } else if (distanceKm <= 2000) {
      return {
        partner: 'Xpressbees Air',
        mode: 'Air Express',
        rate: 159,
        estimatedDays: '2-3 Days',
        daysNumeric: 3,
        rating: 4.7
      };
    } else {
      return {
        partner: 'Xpressbees Air',
        mode: 'Air Express',
        rate: 189,
        estimatedDays: '2-3 Days',
        daysNumeric: 3,
        rating: 4.7
      };
    }
  }

  // Normal / Standard Delivery -> Xpressbees Surface
  if (distanceKm <= 50) {
    return {
      partner: 'Xpressbees Surface',
      mode: 'Surface Ground',
      rate: 49,
      estimatedDays: '2 Days',
      daysNumeric: 2,
      rating: 4.8
    };
  } else if (distanceKm <= 300) {
    return {
      partner: 'Xpressbees Surface',
      mode: 'Surface Ground',
      rate: 69,
      estimatedDays: '3 Days',
      daysNumeric: 3,
      rating: 4.7
    };
  } else if (distanceKm <= 1000) {
    return {
      partner: 'Xpressbees Surface',
      mode: 'Surface Ground',
      rate: 89,
      estimatedDays: '3-4 Days',
      daysNumeric: 4,
      rating: 4.7
    };
  } else if (distanceKm <= 2000) {
    return {
      partner: 'Xpressbees Surface',
      mode: 'Surface Ground',
      rate: 109,
      estimatedDays: '4-5 Days',
      daysNumeric: 5,
      rating: 4.6
    };
  } else {
    return {
      partner: 'Xpressbees Surface',
      mode: 'Surface Ground',
      rate: 139,
      estimatedDays: '5-6 Days',
      daysNumeric: 6,
      rating: 4.5
    };
  }
}

/**
 * Main Shipping Calculation Function:
 * Automatically detects shipping charge by calculating distance and running it against delivery partner
 * Supports Normal (Xpressbees Surface) and Fastest (Xpressbees Air) with ceiling-rounded rates.
 */
async function calculateShipping({
  deliveryPostcode,
  pickupPostcode = null,
  shippingMethod = 'standard',
  weightKg = 0.5,
  subtotal = 0,
  cod = 0
}) {
  const rawMethod = String(shippingMethod || 'standard').toLowerCase();
  const isExpressSelected = rawMethod === 'express' || rawMethod === 'fastest';
  const normalizedMethod = isExpressSelected ? 'express' : 'standard';
  const isCodRequested = Number(cod) === 1 || cod === true || String(cod).toLowerCase() === 'true';

  const targetPin = String(deliveryPostcode || '').replace(/[^0-9]/g, '').slice(0, 6);

  // Retrieve store origin from Shiprocket's active primary pickup address (e.g. 784164),
  // falling back to StoreSetting or DEFAULT_ORIGIN_PINCODE.
  let originPin = pickupPostcode;
  if (!originPin && typeof shiprocketService.getPrimaryPickupPincode === 'function') {
    try {
      originPin = await shiprocketService.getPrimaryPickupPincode();
    } catch (e) {}
  }
  if (!originPin && mongoose.connection.readyState === 1) {
    try {
      const config = await StoreSetting.findOne({ key: 'main_store_config' });
      if (config && config.studioAddress) {
        const pinMatch = config.studioAddress.match(/\b\d{6}\b/);
        if (pinMatch) originPin = pinMatch[0];
      }
    } catch (e) {
      // Use default
    }
  }
  originPin = String(originPin || DEFAULT_ORIGIN_PINCODE).replace(/[^0-9]/g, '').slice(0, 6);

  // 1. Calculate distance
  const distanceInfo = calculateDistanceBetweenPins(originPin, targetPin);
  const distanceKm = distanceInfo.distanceKm;

  // 2. Query delivery partner (Shiprocket live serviceability for both prepaid & COD fees)
  let isLivePartnerRate = false;
  let allCouriers = [];
  let codCouriers = [];
  const numericSubtotal = Math.max(0, Number(subtotal || 0));

  try {
    const [srPrepaid, srCod] = await Promise.all([
      shiprocketService.checkServiceability(originPin, targetPin, weightKg, 0, numericSubtotal),
      shiprocketService.checkServiceability(originPin, targetPin, weightKg, 1, numericSubtotal)
    ]);

    if (srPrepaid && srPrepaid.success && srPrepaid.couriers && srPrepaid.couriers.length > 0) {
      isLivePartnerRate = !srPrepaid.isSimulated;
      allCouriers = srPrepaid.couriers;
    }
    if (srCod && srCod.success && srCod.couriers && srCod.couriers.length > 0) {
      codCouriers = srCod.couriers;
    }
  } catch (srErr) {
    // Shiprocket live query failed, use robust distance matrix fallback
  }

  // 3. Resolve both Normal (Xpressbees Surface) and Fastest (Xpressbees Air) options with full Shiprocket charges
  const stdFallback = getFallbackPartnerRate(distanceKm, 'standard');
  const expFallback = getFallbackPartnerRate(distanceKm, 'express');

  const liveSurface = pickCourierFromList(allCouriers, false);
  const liveAir = pickCourierFromList(allCouriers, true);
  const liveSurfaceCod = pickCourierFromList(codCouriers, false);
  const liveAirCod = pickCourierFromList(codCouriers, true);

  const buildOptionDetails = (livePrepaid, liveCod, fallback, methodKey, label, modeLabel) => {
    const freightRaw = livePrepaid ? (livePrepaid.freightCharge ?? livePrepaid.rawRate) : fallback.rate;
    const whatsappRaw = livePrepaid ? (livePrepaid.whatsappCharges || 0) : 0;
    const coverageRaw = livePrepaid ? (livePrepaid.coverageCharges || 0) : 0;
    const otherRaw = livePrepaid ? (livePrepaid.otherCharges || 0) : 0;
    const entryTaxRaw = livePrepaid ? (livePrepaid.entryTax || 0) : 0;
    const additionalRaw = livePrepaid ? (livePrepaid.additionalCharges || 0) : 0;

    const totalWithoutCodRaw = livePrepaid ? (livePrepaid.rawRate ?? (freightRaw + additionalRaw)) : fallback.rate;
    const rate = Math.max(1, ceilRate(totalWithoutCodRaw));

    // Exact Shiprocket COD charges rounded up cleanly
    const codRaw = liveCod ? (liveCod.codCharges || 0) : 48;
    const totalWithCodRaw = liveCod ? (liveCod.rawRateWithCod ?? (totalWithoutCodRaw + codRaw)) : (totalWithoutCodRaw + codRaw);
    const rateWithCod = Math.max(rate, ceilRate(totalWithCodRaw));
    const codCharges = Math.max(0, rateWithCod - rate);

    return {
      method: methodKey,
      label,
      name: livePrepaid?.name || fallback.partner,
      mode: modeLabel,
      rate,
      rateWithCod,
      codCharges,
      freightCharge: Number(Number(freightRaw).toFixed(2)),
      freightCeil: ceilRate(freightRaw),
      additionalCharges: Number(Number(additionalRaw).toFixed(2)),
      additionalChargesCeil: ceilRate(additionalRaw),
      chargesBreakdown: {
        freightCharge: Number(Number(freightRaw).toFixed(2)),
        whatsappCharges: Number(Number(whatsappRaw).toFixed(2)),
        coverageCharges: Number(Number(coverageRaw).toFixed(2)),
        otherCharges: Number(Number(otherRaw).toFixed(2)),
        entryTax: Number(Number(entryTaxRaw).toFixed(2)),
        codCharges: Number(Number(codRaw).toFixed(2)),
        totalRawWithoutCod: Number(Number(totalWithoutCodRaw).toFixed(2)),
        totalRawWithCod: Number(Number(totalWithCodRaw).toFixed(2))
      },
      etd: livePrepaid?.days ? `${livePrepaid.days} Days` : (livePrepaid?.etd || fallback.estimatedDays),
      expectedDate: computeExpectedDeliveryDate(livePrepaid?.etd, livePrepaid?.days, fallback.daysNumeric),
      rawEtd: livePrepaid?.etd,
      rating: livePrepaid?.rating || fallback.rating
    };
  };

  const standardOpt = buildOptionDetails(liveSurface, liveSurfaceCod, stdFallback, 'standard', 'Normal Delivery', 'Surface Ground');
  const expressOpt = buildOptionDetails(liveAir, liveAirCod, expFallback, 'express', 'Fastest Delivery', 'Priority Air Express');

  const chosenOption = isExpressSelected ? expressOpt : standardOpt;

  const shippingCost = chosenOption.rate;
  const codCharges = chosenOption.codCharges;
  const activeCodFee = isCodRequested ? codCharges : 0;
  const grandTotal = numericSubtotal + shippingCost + activeCodFee;

  const result = {
    success: true,
    originPostcode: originPin,
    deliveryPostcode: targetPin,
    originCity: distanceInfo.origin?.name || 'Narayanpur Studio',
    destinationCity: distanceInfo.destination?.name || 'Customer Destination',
    destinationState: distanceInfo.destination?.state || 'India',
    distanceKm,
    distanceLabel: `${distanceKm} km from ${distanceInfo.origin?.name || 'Studio'}`,
    zone: distanceInfo.zone,
    shippingMethod: normalizedMethod,
    partner: {
      name: chosenOption.name,
      mode: chosenOption.mode,
      estimatedDays: chosenOption.etd,
      expectedDate: chosenOption.expectedDate,
      etd: chosenOption.rawEtd || chosenOption.etd,
      rating: chosenOption.rating || 4.7
    },
    expectedDate: chosenOption.expectedDate,
    shippingCost,
    codCharges,
    additionalCharges: chosenOption.additionalCharges,
    chargesBreakdown: chosenOption.chargesBreakdown,
    subtotal: numericSubtotal,
    total: grandTotal,
    exampleCalculation: `₹${numericSubtotal} (Product price) + ₹${shippingCost} (Shipping charge via ${chosenOption.name}${chosenOption.additionalCharges > 0 ? ` incl. ₹${chosenOption.additionalCharges} Shiprocket fee` : ''})${activeCodFee > 0 ? ` + ₹${activeCodFee} (COD fee)` : ''} = ₹${grandTotal} (Total amount)`,
    isLivePartnerRate,
    options: {
      standard: standardOpt,
      express: expressOpt
    }
  };

  return result;
}

module.exports = {
  calculateDistanceBetweenPins,
  calculateShipping,
  getFallbackPartnerRate,
  DEFAULT_ORIGIN_PINCODE,
  INDIA_PIN_CENTROIDS
};
