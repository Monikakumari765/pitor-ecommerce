package services

const bundleSize = 3
const bundleDiscountPercent = 15

func validateBundleProducts(bundles [][]int, quantities map[int]int) error {
	used := make(map[int]int)
	for _, bundle := range bundles {
		if len(bundle) != bundleSize {
			return ErrInvalidBundle
		}
		if bundle[0] == bundle[1] || bundle[0] == bundle[2] || bundle[1] == bundle[2] {
			return ErrInvalidBundle
		}
		for _, id := range bundle {
			used[id]++
			if used[id] > quantities[id] {
				return ErrInvalidBundle
			}
		}
	}
	return nil
}

func bundleDiscountPaise(bundles [][]int, prices map[int]int64) int64 {
	var totalDiscount int64
	for _, bundle := range bundles {
		var subtotal int64
		for _, id := range bundle {
			subtotal += prices[id]
		}
		totalDiscount += (subtotal*bundleDiscountPercent + 50) / 100
	}
	return totalDiscount
}
