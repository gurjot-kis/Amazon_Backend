import Store from "../../models/store.model.js";
import Product from "../../models/product.model.js";
import ProductVariant from "../../models/productVariant.model.js";
import Order from "../../models/order.model.js";
import ProductService from "../../services/product.service.js";
import { AppError } from "../../utils/AppError.js";
import { toObjectId } from "../../utils/object-id.js";
import {
  buildPagination,
  paginateAggregate,
  parsePagination,
} from "../pagination.service.js";

const LOW_STOCK_LIMIT = 6;
const EXCLUDED_SALE_STATUSES = ["payment_pending", "cancelled"];
const STOCK_STATUS_LABELS = {
  in_stock: "In stock",
  out_of_stock: "Out of stock",
};

const assertVendorStore = async (vendor_id, store_id) => {
  if (!store_id || !String(store_id).trim()) {
    throw new AppError(400, "store_id is required");
  }

  const vendorId = toObjectId(vendor_id, "vendor_id");
  const storeId = toObjectId(store_id, "store_id");
  const store = await Store.findOne({ _id: storeId, vendor_id: vendorId })
    .select("_id")
    .lean()
    .exec();

  if (!store) {
    throw new AppError(404, "Store not found");
  }

  return { vendorId, storeId };
};

const mapVariant = (variant) => ({
  _id: variant._id,
  sku: variant.sku || "",
  price: variant.price,
  sellingPrice: variant.sellingPrice,
  costPrice: variant.costPrice,
  stock: variant.stock,
  stockStatus: variant.stockStatus,
  images: variant.images || [],
  attributes: (variant.combination || []).map((item) => ({
    type: {
      _id: item.variant_type_id?._id || null,
      name: item.variant_type_id?.name || "",
    },
    option: {
      _id: item.variant_option_id?._id || null,
      value: item.variant_option_id?.value || "",
      label:
        item.variant_option_id?.label || item.variant_option_id?.value || "",
    },
  })),
});

const attachVariants = async (products) => {
  const productIds = products
    .filter((product) => product.hasVariants)
    .map((product) => product._id);

  if (!productIds.length) {
    return products.map((product) => ({ ...product, variants: [] }));
  }

  const variants = await ProductVariant.find({
    product_id: { $in: productIds },
    status: "active",
  })
    .populate("combination.variant_type_id", "name _id")
    .populate("combination.variant_option_id", "value label _id")
    .lean()
    .exec();

  const variantsByProduct = new Map();
  for (const variant of variants) {
    const key = String(variant.product_id);
    const list = variantsByProduct.get(key) || [];
    list.push(mapVariant(variant));
    variantsByProduct.set(key, list);
  }

  return products.map((product) => ({
    ...product,
    variants: variantsByProduct.get(String(product._id)) || [],
  }));
};

export const PosProductService = {
  listByCategory: async ({
    vendor_id,
    store_id,
    category_id,
    page,
    limit,
    search,
  }) => {
    if (!category_id || !String(category_id).trim()) {
      throw new AppError(400, "category_id is required");
    }

    const { vendorId, storeId } = await assertVendorStore(vendor_id, store_id);
    toObjectId(category_id, "category_id");

    const result = await ProductService.getProductsByCategoryId({
      category_id: String(category_id).trim(),
      store_id: String(storeId),
      user_id: vendorId,
      page,
      limit,
      search,
    });

    return {
      ...result,
      data: await attachVariants(result.data || []),
    };
  },

  searchByName: async ({ vendor_id, store_id, name, page, limit }) => {
    const term = String(name || "").trim();
    if (!term) {
      throw new AppError(400, "name is required");
    }

    const { storeId } = await assertVendorStore(vendor_id, store_id);
    const result = await ProductService.getAllProducts({
      store_id: String(storeId),
      search: term,
      status: "active",
      page,
      limit,
    });

    return {
      ...result,
      data: await attachVariants(result.data || []),
    };
  },

  getDetails: async ({ vendor_id, store_id, product_id }) => {
    if (!product_id || !String(product_id).trim()) {
      throw new AppError(400, "product_id is required");
    }

    const { vendorId, storeId } = await assertVendorStore(vendor_id, store_id);
    const productId = toObjectId(product_id, "product_id");

    const product = await Product.findOne({
      _id: productId,
      store_id: storeId,
    })
      .select("_id")
      .lean()
      .exec();

    if (!product) {
      throw new AppError(404, "Product not found");
    }

    return ProductService.getMobileProductById(String(productId), {
      user_id: vendorId,
    });
  },

  listLowStock: async ({ vendor_id, store_id, page, limit }) => {
    const { storeId } = await assertVendorStore(vendor_id, store_id);
    const paginationInput = parsePagination({ page, limit });
    const filter = {
      store_id: storeId,
      status: "active",
      stock: { $lt: LOW_STOCK_LIMIT },
    };

    const [products, total] = await Promise.all([
      Product.find(filter)
        .select("_id name mainImage stock sellingPrice currency stockStatus")
        .sort({ stock: 1, name: 1 })
        .skip(paginationInput.skip)
        .limit(paginationInput.limit)
        .lean()
        .exec(),
      Product.countDocuments(filter).exec(),
    ]);

    return {
      data: products.map((product) => ({
        _id: product._id,
        name: product.name,
        mainImage: product.mainImage || "",
        stock: product.stock,
        sellingPrice: product.sellingPrice,
        currency: product.currency,
        stockStatus:
          STOCK_STATUS_LABELS[product.stockStatus] || product.stockStatus,
      })),
      pagination: buildPagination(total, paginationInput),
    };
  },

  listTopSelling: async ({ vendor_id, store_id, page, limit }) => {
    const { storeId } = await assertVendorStore(vendor_id, store_id);
    const paginationInput = parsePagination({ page, limit });

    const { data, pagination } = await paginateAggregate(
      Order,
      [
        {
          $match: {
            store_id: storeId,
            status: { $nin: EXCLUDED_SALE_STATUSES },
          },
        },
        { $unwind: "$items" },
        {
          $group: {
            _id: "$items.product_id",
            sold_quantity: { $sum: "$items.quantity" },
            name: { $first: "$items.name" },
            mainImage: { $first: "$items.mainImage" },
            sellingPrice: { $first: "$items.sellingPrice" },
          },
        },
        {
          $lookup: {
            from: "products",
            localField: "_id",
            foreignField: "_id",
            as: "product",
            pipeline: [
              {
                $project: {
                  name: 1,
                  mainImage: 1,
                  sellingPrice: 1,
                  currency: 1,
                },
              },
            ],
          },
        },
        { $unwind: { path: "$product", preserveNullAndEmptyArrays: true } },
        { $sort: { sold_quantity: -1, _id: 1 } },
      ],
      paginationInput,
    );

    return {
      data: data.map((row, index) => ({
        _id: row._id,
        name: row.product?.name || row.name || "",
        mainImage: row.product?.mainImage || row.mainImage || "",
        sellingPrice: row.product?.sellingPrice ?? row.sellingPrice ?? 0,
        currency: row.product?.currency || "",
        sold_quantity: row.sold_quantity,
        rank: paginationInput.skip + index + 1,
      })),
      pagination,
    };
  },
};
