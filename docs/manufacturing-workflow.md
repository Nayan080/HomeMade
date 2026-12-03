# Manufacturing

1. Set up a warehouse, supplier, ingredients and raw material units.
2. Create a raw material record for each packaging item, then associate it with a packaging record.
3. Create a purchase order and receive lots into the warehouse. Record quantities, codes and expiry dates. Partial receipts are supported and carry the original purchase unit cost.
4. Create a versioned recipe for a product pack, with output yield and material quantities. Plan a production order in the warehouse.
5. Start production. The API records FEFO consumption from eligible lots using the recipe snapshot for the plan.
6. Complete production with actual output, a batch code, best-before date and other costs.
7. Record the quality inspection. For an approved batch, enter packaging lots by material and quantity, which the system allocates FEFO. Approval opens finished inventory and writes a production movement. Rejection keeps the batch out of inventory.
8. Use batch allocations, production consumption and receipt records to investigate traceability.
