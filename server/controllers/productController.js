const mongoose = require('mongoose');
const Product = require('../models/Product');
const { generateAutomatedTags } = require('../utils/tagAutomation');
const { computeGstFromBasePrice, extractIncludedGstFromTotalPrice } = require('../utils/gstHelper');

// Helper to construct robust query matching by SKU product code, slug ID, or MongoDB _id
const buildProductQuery = (rawId) => {
  if (!rawId) return { id: '__none__' };
  const paramId = decodeURIComponent(rawId).trim();
  const escaped = paramId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const conditions = [
    { id: paramId },
    { id: rawId },
    { id: { $regex: `^${escaped}$`, $options: 'i' } },
    { sku: paramId.toUpperCase() },
    { sku: { $regex: `^${escaped}$`, $options: 'i' } }
  ];
  try {
    const mg = mongoose || require('mongoose');
    if (mg && mg.Types && mg.Types.ObjectId.isValid(paramId)) {
      try {
        conditions.push({ _id: new mg.Types.ObjectId(paramId) });
      } catch (e) {}
      conditions.push({ _id: paramId });
    }
  } catch (err) {
    if (/^[0-9a-fA-F]{24}$/.test(paramId)) {
      conditions.push({ _id: paramId });
    }
  }
  return { $or: conditions };
};

// @desc    Get all products with filtering, search, sort
// @route   GET /api/products
exports.getProducts = async (req, res) => {
  try {
    const { category, subcategory, search, sort } = req.query;
    let query = {};

    if (category && category !== 'all') {
      query.category = category;
    }

    if (subcategory && subcategory !== 'all') {
      query.subcategory = subcategory;
    }

    if (search && search.trim()) {
      const q = search.trim();
      query.$or = [
        { name: { $regex: q, $options: 'i' } },
        { description: { $regex: q, $options: 'i' } },
        { categoryName: { $regex: q, $options: 'i' } },
        { subcategoryName: { $regex: q, $options: 'i' } },
        { tags: { $regex: q, $options: 'i' } }
      ];
    }

    let sortOptions = {};
    if (sort === 'price-asc') {
      sortOptions.price = 1;
    } else if (sort === 'price-desc') {
      sortOptions.price = -1;
    } else if (sort === 'rating') {
      sortOptions.rating = -1;
    }

    const products = await Product.find(query).sort(sortOptions);
    res.json({ success: true, count: products.length, data: products });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Get single product by ID
// @route   GET /api/products/:id
exports.getProductById = async (req, res) => {
  try {
    const query = buildProductQuery(req.params.id);
    const product = await Product.findOne(query);
    if (!product) {
      return res.status(404).json({ success: false, message: 'Product not found' });
    }
    res.json({ success: true, data: product });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Generate a guaranteed unique product code (SKU)
 */
async function generateUniqueSku(category) {
  const cat = (category || '').toLowerCase();
  const catPrefix = cat.includes('bag') ? 'BGB-OCB'
    : cat.includes('plush') ? 'BGB-PLS'
    : cat.includes('floral') ? 'BGB-FLR'
    : cat.includes('apparel') ? 'BGB-CKC'
    : 'BGB-PWS';

  // Try standard 2-digit sequence first
  for (let i = 0; i < 200; i++) {
    const candidate = `${catPrefix}-0${Math.floor(10 + Math.random() * 90)}`;
    const exists = await Product.findOne({ sku: candidate });
    if (!exists) return candidate;
  }

  // Expand to 4-digit sequence if 2-digit is saturated
  for (let i = 0; i < 500; i++) {
    const candidate = `${catPrefix}-${Math.floor(1000 + Math.random() * 9000)}`;
    const exists = await Product.findOne({ sku: candidate });
    if (!exists) return candidate;
  }

  return `${catPrefix}-${Date.now().toString().slice(-6)}`;
}

// @desc    Create a new product (Admin)
// @route   POST /api/products
exports.createProduct = async (req, res) => {
  try {
    const {
      name,
      category,
      categoryName,
      subcategory,
      subcategoryName,
      price,
      basePrice,
      gstRate,
      gstAmount,
      originalPrice,
      image,
      images,
      badge,
      description,
      leadTime,
      weight,
      dimensions,
      length,
      breadth,
      height,
      costPrice,
      colors,
      sizes,
      variants,
      tags,
      inStock,
      specs
    } = req.body;

    const hasBasePrice = basePrice !== undefined && basePrice !== null && basePrice !== '' && Number(basePrice) > 0;
    const gstBreakdown = hasBasePrice
      ? computeGstFromBasePrice(basePrice)
      : extractIncludedGstFromTotalPrice(price, undefined, gstRate, gstAmount);
    const resolvedPrice = hasBasePrice ? gstBreakdown.totalPrice : Number(price);

    if (!name || !resolvedPrice || resolvedPrice <= 0) {
      return res.status(400).json({ success: false, message: 'Name and a valid price are required' });
    }

    const imagesList = Array.isArray(images) && images.length > 0 
      ? images 
      : (image ? [image] : []);
    const validImages = imagesList.filter(img => img && typeof img === 'string' && img.trim().length > 0);
    const nonMockImage = validImages.find(img => !img.includes('/assets/images/'));
    const primaryImage = nonMockImage || validImages[0] || image || '';

    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)+/g, '') + '-' + Math.floor(100 + Math.random() * 900);

    let finalTags = [];
    if (Array.isArray(tags)) {
      finalTags = tags.map(t => String(t).trim().toLowerCase()).filter(Boolean);
    } else if (typeof tags === 'string' && tags.trim()) {
      finalTags = tags.split(',').map(t => t.trim().toLowerCase()).filter(Boolean);
    }
    const autoTags = generateAutomatedTags({
      category,
      categoryName,
      subcategory,
      subcategoryName,
      name,
      description
    });
    finalTags = Array.from(new Set([...finalTags, ...autoTags])).slice(0, 15);

    // Product code (SKU) must be strictly unique and permanent
    let initialSku = (req.body.sku || '').trim().toUpperCase();
    if (initialSku) {
      // Validate uniqueness against existing products
      const existingProductWithSku = await Product.findOne({
        sku: { $regex: new RegExp(`^${initialSku.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') }
      });
      if (existingProductWithSku) {
        return res.status(400).json({
          success: false,
          message: `Product code / SKU "${initialSku}" is already in use by "${existingProductWithSku.name}". Product codes must be strictly unique.`
        });
      }
    } else {
      // Auto-generate guaranteed unique SKU
      initialSku = await generateUniqueSku(category);
    }

    const newProduct = await Product.create({
      id: slug,
      sku: initialSku,
      name,
      category: category || 'accessories',
      categoryName: categoryName || (category ? category.charAt(0).toUpperCase() + category.slice(1) : 'Handcrafted Accessories'),
      subcategory: subcategory || '',
      subcategoryName: subcategoryName || '',
      price: resolvedPrice,
      basePrice: gstBreakdown.basePrice,
      gstRate: gstBreakdown.gstRate,
      gstAmount: gstBreakdown.gstAmount,
      originalPrice: originalPrice ? Number(originalPrice) : undefined,
      image: primaryImage,
      images: validImages.length > 0 ? validImages : (primaryImage ? [primaryImage] : []),
      badge: badge || '',
      rating: 5.0,
      reviewsCount: 0,
      leadTime: leadTime || 'Ready to ship (1-2 days)',
      weight: Number(weight || 150),
      dimensions: {
        length: Number(dimensions?.length ?? length ?? 0),
        breadth: Number(dimensions?.breadth ?? breadth ?? 0),
        height: Number(dimensions?.height ?? height ?? 0),
        unit: 'cm'
      },
      costPrice: Number(costPrice || 0),
      description: (description && description.trim()) ? description.trim() : `${name} - Handcrafted crochet artisanal creation made with premium milk cotton yarn.`,
      specs: specs || {},
      colors: Array.isArray(colors) ? colors.map(c => {
        if (typeof c === 'string') return { name: c, hex: '#C69B83' };
        return { name: c.name || 'Artisanal Hue', hex: c.hex || '#C69B83' };
      }) : [],
      sizes: Array.isArray(sizes) ? sizes : [],
      variants: Array.isArray(variants) ? variants : [],
      tags: finalTags,
      inStock: inStock !== undefined ? Boolean(inStock) : true
    });

    res.status(201).json({ success: true, data: newProduct });
  } catch (error) {
    if (error.code === 11000 || (error.message && error.message.includes('sku'))) {
      return res.status(400).json({
        success: false,
        message: 'Product code / SKU must be strictly unique. The specified code is already assigned to another product.'
      });
    }
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Update an existing product (Admin)
// @route   PUT /api/products/:id
exports.updateProduct = async (req, res) => {
  try {
    const query = buildProductQuery(req.params.id);
    let product = await Product.findOne(query);
    if (!product) {
      return res.status(404).json({ success: false, message: 'Product not found' });
    }

    const updates = { ...req.body };
    if (updates.basePrice !== undefined && updates.basePrice !== null && updates.basePrice !== '' && Number(updates.basePrice) > 0) {
      const gstBreakdown = computeGstFromBasePrice(updates.basePrice);
      updates.basePrice = gstBreakdown.basePrice;
      updates.gstRate = gstBreakdown.gstRate;
      updates.gstAmount = gstBreakdown.gstAmount;
      updates.price = gstBreakdown.totalPrice;
    } else if (updates.price !== undefined) {
      const resolvedTotal = Number(updates.price);
      const gstBreakdown = extractIncludedGstFromTotalPrice(resolvedTotal);
      updates.price = resolvedTotal;
      updates.basePrice = gstBreakdown.basePrice;
      updates.gstRate = gstBreakdown.gstRate;
      updates.gstAmount = gstBreakdown.gstAmount;
    }
    if (updates.originalPrice !== undefined) updates.originalPrice = Number(updates.originalPrice);
    if (updates.costPrice !== undefined) updates.costPrice = Number(updates.costPrice);
    if (updates.weight !== undefined) updates.weight = Number(updates.weight);
    if (updates.dimensions !== undefined || updates.length !== undefined || updates.breadth !== undefined || updates.height !== undefined) {
      updates.dimensions = {
        length: Number(updates.dimensions?.length ?? updates.length ?? product.dimensions?.length ?? 0),
        breadth: Number(updates.dimensions?.breadth ?? updates.breadth ?? product.dimensions?.breadth ?? 0),
        height: Number(updates.dimensions?.height ?? updates.height ?? product.dimensions?.height ?? 0),
        unit: 'cm'
      };
      delete updates.length;
      delete updates.breadth;
      delete updates.height;
    }
    if (Array.isArray(updates.images)) {
      const cleanedImages = updates.images.map(u => String(u || '').trim()).filter(Boolean);
      updates.images = cleanedImages;
      if (cleanedImages.length > 0 && !updates.image) {
        updates.image = cleanedImages[0];
      }
    } else if (typeof updates.image === 'string' && updates.image.trim()) {
      const existing = Array.isArray(product.images) ? product.images.filter(Boolean) : [];
      if (!existing.includes(updates.image.trim())) {
        updates.images = [updates.image.trim(), ...existing];
      }
    }

    if (updates.tags !== undefined) {
      if (Array.isArray(updates.tags)) {
        updates.tags = updates.tags.map(t => String(t).trim().toLowerCase()).filter(Boolean);
      } else if (typeof updates.tags === 'string') {
        updates.tags = updates.tags.split(',').map(t => t.trim().toLowerCase()).filter(Boolean);
      }
    }
    if (!updates.tags || updates.tags.length === 0) {
      const autoTags = generateAutomatedTags({
        category: updates.category || product.category,
        categoryName: updates.categoryName || product.categoryName,
        subcategory: updates.subcategory || product.subcategory,
        subcategoryName: updates.subcategoryName || product.subcategoryName,
        name: updates.name || product.name,
        description: updates.description || product.description
      });
      updates.tags = Array.from(new Set([...(product.tags || []), ...autoTags])).slice(0, 15);
    }

    // Do not overwrite immutable MongoDB identifiers, version keys, or SKU
    delete updates._id;
    delete updates.__v;
    delete updates.id;
    // Product code / SKU is permanently fixed once generated/created and can never be changed
    delete updates.sku;

    const updated = await Product.findOneAndUpdate(query, { $set: updates }, { new: true });
    res.json({ success: true, data: updated || product });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Delete a product (Admin)
// @route   DELETE /api/products/:id
exports.deleteProduct = async (req, res) => {
  try {
    const query = buildProductQuery(req.params.id);
    const deleted = await Product.findOneAndDelete(query);
    if (!deleted) {
      return res.status(404).json({ success: false, message: 'Product not found' });
    }

    // Permanently mark database as seeded so deleted dummy products never re-seed
    const StoreSetting = require('../models/StoreSetting');
    await StoreSetting.updateOne(
      { key: 'main_store_config' },
      { $set: { hasSeededProducts: true } },
      { upsert: true }
    );

    res.json({ success: true, message: 'Product deleted permanently', id: req.params.id });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Check whether a product code (SKU) is unique and available
// @route   GET /api/products/validate-sku?sku=...
exports.validateSku = async (req, res) => {
  try {
    const sku = (req.query.sku || '').trim().toUpperCase();
    const excludeId = (req.query.excludeId || '').trim();

    if (!sku) {
      return res.status(400).json({
        success: false,
        available: false,
        message: 'Product code is required for validation'
      });
    }

    const query = {
      sku: { $regex: new RegExp(`^${sku.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') }
    };
    if (excludeId) {
      const mongoose = require('mongoose');
      const isObjectId = mongoose.Types.ObjectId.isValid(excludeId);
      if (isObjectId) {
        query._id = { $ne: new mongoose.Types.ObjectId(excludeId) };
      } else {
        query.id = { $ne: excludeId };
      }
    }

    const existing = await Product.findOne(query);
    if (existing) {
      return res.json({
        success: true,
        available: false,
        message: `Product code "${sku}" is already assigned to "${existing.name}". Product codes must be strictly unique.`,
        productName: existing.name
      });
    }

    return res.json({
      success: true,
      available: true,
      message: `Product code "${sku}" is unique and available.`
    });
  } catch (error) {
    res.status(500).json({ success: false, available: false, message: error.message });
  }
};
