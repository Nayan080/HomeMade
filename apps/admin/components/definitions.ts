export type Field = {
  key: string; label: string; type?: "text" | "long" | "number" | "decimal" | "yes" | "date" | "select" | "ref" | "list" | "refs" | "image";
  required?: boolean; nullable?: boolean; defaultValue?: string | number | boolean; choices?: string[]; source?: string; children?: Field[];
};
const t = (key: string, label: string, required = false): Field => ({ key, label, required });
const long = (key: string, label: string, required = false): Field => ({ key, label, type: "long", required });
const n = (key: string, label: string, defaultValue?: number): Field => ({ key, label, type: "number", required: defaultValue === undefined, defaultValue });
const d = (key: string, label: string, defaultValue?: string): Field => ({ key, label, type: "decimal", required: defaultValue === undefined, defaultValue });
const b = (key: string, label: string, defaultValue = false): Field => ({ key, label, type: "yes", defaultValue });
const nullable = (field: Field): Field => ({ ...field, required: false, nullable: true });
const date = (key: string, label: string, required = true): Field => ({ key, label, type: "date", required });
const ref = (key: string, label: string, source: string): Field => ({ key, label, type: "ref", required: true, source });
const list = (key: string, label: string, children: Field[]): Field => ({ key, label, type: "list", children });
const image = (key: string, label: string): Field => ({ key, label, type: "image", required: true });
const r = (name: string) => "admin/records/" + name;
const ops = (name: string) => "admin/operations/" + name;
export type Resource = { title: string; fields: Field[]; columns: string[]; endpoint?: string; createOnly?: boolean };
export const resources: Record<string, Resource> = {
  products: { title: "Products", columns: ["name","slug","published","featured","shelfDays"], fields: [
    t("name","Product name",true), t("slug","URL slug",true), ref("categoryId","Collection",r("categories")), long("description","Description",true),
    long("ingredients","Ingredients"), long("allergens","Allergens"), long("nutrition","Nutrition"), long("storage","Storage instructions"), long("manufacturing","Manufacturing"),
    n("shelfDays","Shelf life (days)",90), b("published","Published"), b("featured","Featured"), nullable(t("seoTitle","SEO title")), nullable(t("seoDescription","SEO description")),
    list("images","Product images",[image("url","Image URL"), t("alt","Alternative text",true)]),
    list("attributes","Extra product details",[t("name","Label",true),t("value","Value",true)]),
  ] },
  categories: { title: "Collections", columns: ["name","slug","description"], fields: [t("name","Name",true),t("slug","URL slug",true),long("description","Description"),nullable(image("imageUrl","Collection image"))] },
  variants: { title: "Product packs", columns: ["sku","label","grams","retail","wholesale","active"], fields: [
    ref("productId","Product",r("products")), t("sku","SKU",true), t("label","Pack label",true), n("grams","Net weight (grams)"), d("mrp","MRP (INR)"), d("retail","Selling price (INR)"),
    nullable(d("wholesale","Wholesale price (INR)")),n("wholesaleMoq","Wholesale minimum",1),d("taxRate","Included tax rate (%)","0"),nullable(t("hsn","HSN")),
    b("active","Available",true), n("lowStock","Low-stock threshold",10),
  ] },
  banners: { title: "Banners", columns: ["slot","title","active"], fields: [t("slot","Slot (announcement, hero, story, wholesale, or footer)",true), t("title","Title",true),long("body","Copy"),nullable(image("imageUrl","Image")),nullable(t("link","Link")),b("active","Active",true)] },
  pages: { title: "Website pages", columns: ["title","slug","published"], fields: [t("slug","URL slug",true),t("title","Title",true),long("body","Page content",true),b("published","Published"),nullable(t("seoTitle","SEO title")),nullable(t("seoDescription","SEO description"))] },
  faqs: { title: "FAQ", columns: ["question","position","published"], fields: [t("question","Question",true),long("answer","Answer",true),n("position","Sort position",0),b("published","Published",true)] },
  testimonials: { title: "Testimonials", columns: ["name","body","published"], fields: [t("name","Customer name",true),long("body","Testimonial",true),b("published","Published")] },
  coupons: { title: "Coupons", columns: ["code","value","percentage","active","startsAt","endsAt"], fields: [
    t("code","Coupon code",true),b("percentage","Percentage discount"),d("value","Discount value"),d("minimum","Minimum subtotal","0"),
    date("startsAt","Starts"),date("endsAt","Ends"),nullable(n("limit","Total use limit")),n("perCustomer","Maximum per customer",1),
    b("active","Active",true),b("wholesale","Allow on wholesale orders"),nullable(t("eligibleEmail","Restrict to customer email")),
    {key:"productIds",label:"Eligible products",type:"refs",source:r("products")},{key:"categoryIds",label:"Eligible collections",type:"refs",source:r("categories")},
  ] },
  warehouses: { title: "Warehouses", columns: ["code","name","active"], fields: [t("code","Warehouse code",true),t("name","Name",true),b("active","Active",true)] },
  suppliers: { title: "Suppliers", columns: ["name","email","phone","gstin"], fields: [t("name","Supplier name",true),nullable(t("email","Email")),nullable(t("phone","Phone")),nullable(long("address","Address")),nullable(t("gstin","GSTIN"))] },
  materials: { title: "Raw materials", columns: ["sku","name","unit","active"], fields: [t("name","Name",true),t("sku","SKU",true),t("unit","Stock unit (e.g. kg)",true),nullable(ref("categoryId","Material category",r("material-categories"))),b("active","Active",true)] },
  "material-categories": { title: "Material categories", columns: ["name"], fields: [t("name","Category name",true)] },
  packaging: { title: "Packaging materials", columns: ["material.name","material.sku"], fields: [ref("materialId","Source material",r("materials"))], createOnly: true },
  purchases: { title: "Purchase orders", endpoint: ops("purchases"), columns: ["reference","supplier.name","status","createdAt"], createOnly: true, fields: [
    ref("supplierId","Supplier",r("suppliers")),t("reference","Purchase order reference",true),list("items","Purchase lines",[ref("materialId","Material",r("materials")),d("quantity","Quantity"),d("unitCost","Cost per stock unit")]),
  ] },
  recipes: { title: "Recipes", endpoint: ops("recipes"), columns: ["name","variant.sku","version","yieldUnits"], createOnly: true, fields: [
    ref("variantId","Finished product pack",r("variants")),t("name","Recipe name",true),n("version","Version"),n("yieldUnits","Pack yield"),list("items","Ingredients",[ref("materialId","Raw material",r("materials")),d("quantity","Quantity per yield")]),
  ] },
  production: { title: "Production", endpoint: ops("production"), columns: ["id","status","plannedUnits","actualUnits","materialCost"], createOnly: true, fields: [ref("recipeId","Recipe",ops("recipes")),ref("warehouseId","Warehouse",r("warehouses")),n("plannedUnits","Planned units")] },
  "payment-terms": { title: "Payment terms", columns: ["name","days"], fields: [t("name","Terms name",true),n("days","Payment days")] },
};
export const settingsFields = [
  t("businessName","Business name",true),long("address","Registered business address"),t("contactEmail","Contact email"),t("phone","Phone"),t("gstin","GSTIN"),t("fssai","FSSAI licence"),
  t("instagram","Instagram URL"), d("shippingFee","Shipping fee (INR)","0"), d("freeShippingAt","Free shipping threshold (0 disables)","0"),
  b("codEnabled","Cash on delivery"),b("maintenance","Pause checkout"),
  { ...t("orderPrefix","Order prefix",true),defaultValue:"NN-" }, { ...t("invoicePrefix","Invoice prefix",true),defaultValue:"INV-" },
];
export const fields = { t, long, n, d, b, nullable, date, ref, list, r, ops };
