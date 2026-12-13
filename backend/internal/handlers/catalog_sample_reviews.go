package handlers

type reviewSampleProfile struct {
	ratingTenths int
	count        int
}

func (profile reviewSampleProfile) forSKU(sku string) reviewSampleProfile {
	if profile.count > 0 {
		return profile
	}

	// Match the browser fallback for products without a seeded profile.
	hash := 0
	for index := 0; index < len(sku); index++ {
		hash = (hash*31 + int(sku[index])) % 9973
	}
	return reviewSampleProfile{ratingTenths: 43 + hash%6, count: 18 + (hash/6)%31}
}

func (profile reviewSampleProfile) fiveStarCount() int {
	return ((profile.ratingTenths-40)*profile.count + 5) / 10
}

func (product *Product) applySampleRating(profile reviewSampleProfile) {
	if product.ReviewCount > 0 {
		return
	}

	profile = profile.forSKU(product.SKU)
	fiveStars := profile.fiveStarCount()
	product.AvgRating = 4 + float64(fiveStars)/float64(profile.count)
	product.ReviewCount = int64(profile.count)
	product.SampleReviewCount = product.ReviewCount
	product.SampleFiveStarCount = &fiveStars
}

func (profile reviewSampleProfile) reviews(productID int, notes []ProductReview) []ProductReview {
	reviews := make([]ProductReview, profile.count)
	fiveStars := profile.fiveStarCount()
	for index := range reviews {
		rating := 4
		if (index+1)*fiveStars/profile.count > index*fiveStars/profile.count {
			rating = 5
		}
		review := ProductReview{
			ID: -(index + 1), ProductID: productID, UserName: "Pitor sample", Rating: rating, IsSample: true,
		}
		if index < len(notes) {
			review.Comment = notes[index].Comment
		}
		reviews[index] = review
	}
	return reviews
}
