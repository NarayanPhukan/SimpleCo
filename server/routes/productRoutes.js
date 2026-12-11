const express = require('express');
const router = express.Router();
const { requireAdmin } = require('../middleware/authMiddleware');
const {
  getProducts,
  getProductById,
  createProduct,
  updateProduct,
  deleteProduct,
  validateSku
} = require('../controllers/productController');

router.get('/', getProducts);
router.get('/validate-sku', validateSku);
router.post('/', requireAdmin, createProduct);
router.get('/:id', getProductById);
router.put('/:id', requireAdmin, updateProduct);
router.delete('/:id', requireAdmin, deleteProduct);

module.exports = router;
