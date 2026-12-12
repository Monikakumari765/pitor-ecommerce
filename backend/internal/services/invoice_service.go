package services

import (
	"bytes"
	_ "embed"
	"encoding/json"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode"

	"github.com/go-pdf/fpdf"
)

//go:embed fonts/DejaVuSansCondensed.ttf
var invoiceFont []byte

const (
	invoiceMargin = 15.0
	invoiceWidth  = 180.0
	invoiceLine   = 5.0
	invoiceBottom = 275.0
)

var invoiceColumns = [...]struct {
	label string
	width float64
	align string
}{
	{"#", 10, "C"},
	{"Product Name", 70, "L"},
	{"SKU", 36, "L"},
	{"Qty", 14, "R"},
	{"Unit Price", 25, "R"},
	{"Line Total", 25, "R"},
}

func GenerateOrderInvoicePDF(order Order, items []OrderItem) ([]byte, error) {
	orderDate := order.CreatedAt.In(time.FixedZone("IST", 5*60*60+30*60))
	number := fmt.Sprintf("INV-%d-%d", orderDate.Year(), order.ID)
	pdf := fpdf.New("P", "mm", "A4", "")
	pdf.SetMargins(invoiceMargin, invoiceMargin, invoiceMargin)
	pdf.SetAutoPageBreak(false, 0)
	pdf.SetCellMargin(2)
	pdf.SetTitle("Pitor Tax Invoice "+number, true)
	pdf.AddUTF8FontFromBytes("DejaVu", "", invoiceFont)
	if err := pdf.Error(); err != nil {
		return nil, fmt.Errorf("load invoice font: %w", err)
	}
	pdf.SetHeaderFunc(func() {
		pdf.SetXY(invoiceMargin, invoiceMargin)
		pdf.SetFont("Helvetica", "B", 12)
		pdf.SetTextColor(24, 44, 70)
		pdf.CellFormat(90, 7, "PITOR E-COMMERCE", "", 0, "L", false, 0, "")
		pdf.CellFormat(90, 7, number, "", 1, "R", false, 0, "")
		pdf.SetDrawColor(34, 93, 165)
		pdf.SetLineWidth(0.6)
		pdf.Line(invoiceMargin, 25, invoiceMargin+invoiceWidth, 25)
		pdf.SetY(30)
	})
	pdf.SetFooterFunc(func() {
		pdf.SetXY(invoiceMargin, 281)
		pdf.SetDrawColor(214, 224, 236)
		pdf.SetLineWidth(0.25)
		pdf.Line(invoiceMargin, 280, invoiceMargin+invoiceWidth, 280)
		pdf.SetFont("Helvetica", "", 8)
		pdf.SetTextColor(79, 97, 117)
		pdf.CellFormat(invoiceWidth, 6, fmt.Sprintf("Page %d", pdf.PageNo()), "", 0, "R", false, 0, "")
	})

	pdf.AddPage()
	pdf.SetFont("Helvetica", "B", 22)
	pdf.CellFormat(invoiceWidth, 11, "Tax Invoice", "", 1, "L", false, 0, "")
	pdf.SetFont("DejaVu", "", 10)
	pdf.CellFormat(90, 7, "Order Date: "+orderDate.Format("02 Jan 2006"), "", 0, "L", false, 0, "")
	pdf.CellFormat(90, 7, "Order Status: "+order.Status, "", 1, "R", false, 0, "")
	if order.RazorpayPaymentID != "" {
		for _, line := range pdf.SplitText(invoiceText("Razorpay Payment ID: "+order.RazorpayPaymentID), invoiceWidth) {
			pdf.CellFormat(invoiceWidth, invoiceLine, line, "", 1, "L", false, 0, "")
		}
	}
	writeInvoiceAddresses(pdf, order)

	var subtotal int64
	pdf.Ln(8)
	ensureInvoiceRoom(pdf, 15)
	writeInvoiceTableHeader(pdf)
	for index, item := range items {
		price := amountToPaise(item.UnitPrice)
		lineTotal := price * int64(item.Quantity)
		subtotal += lineTotal
		writeInvoiceItem(pdf, index, item, price, lineTotal)
	}

	writeInvoiceSummary(pdf, subtotal, amountToPaise(order.DiscountAmount), amountToPaise(order.ShippingFee), amountToPaise(order.TotalAmount))

	var output bytes.Buffer
	if err := pdf.Output(&output); err != nil {
		return nil, fmt.Errorf("generate order invoice: %w", err)
	}
	return output.Bytes(), nil
}

func writeInvoiceAddresses(pdf *fpdf.Fpdf, order Order) {
	const columnWidth = invoiceWidth / 2
	pdf.Ln(7)
	pdf.SetFont("Helvetica", "B", 10)
	pdf.SetFillColor(237, 243, 250)
	pdf.CellFormat(columnWidth, 8, "Bill To", "", 0, "L", true, 0, "")
	pdf.CellFormat(columnWidth, 8, "Ship To", "", 1, "L", true, 0, "")

	pdf.Ln(2)
	pdf.SetFont("DejaVu", "", 10)
	billing := pdf.SplitText(invoiceText(order.CustomerName+"\n"+order.CustomerEmail), columnWidth)
	shipping := pdf.SplitText(invoiceText(order.CustomerName+"\n"+invoiceAddress(order.ShippingAddress)), columnWidth)
	for index := range max(len(billing), len(shipping)) {
		ensureInvoiceRoom(pdf, invoiceLine)
		var left, right string
		if index < len(billing) {
			left = billing[index]
		}
		if index < len(shipping) {
			right = shipping[index]
		}
		pdf.CellFormat(columnWidth, invoiceLine, left, "", 0, "L", false, 0, "")
		pdf.CellFormat(columnWidth, invoiceLine, right, "", 1, "L", false, 0, "")
	}
}

func writeInvoiceTableHeader(pdf *fpdf.Fpdf) {
	pdf.SetFont("Helvetica", "B", 9)
	pdf.SetTextColor(255, 255, 255)
	pdf.SetFillColor(24, 44, 70)
	for _, column := range invoiceColumns {
		pdf.CellFormat(column.width, 8, column.label, "", 0, column.align, true, 0, "")
	}
	pdf.Ln(8)
	pdf.SetTextColor(24, 44, 70)
	pdf.SetFont("DejaVu", "", 9)
}

func writeInvoiceItem(pdf *fpdf.Fpdf, index int, item OrderItem, price, lineTotal int64) {
	values := [...]string{
		strconv.Itoa(index + 1),
		item.ProductName,
		item.SKU,
		strconv.Itoa(item.Quantity),
		invoiceAmount(price),
		invoiceAmount(lineTotal),
	}
	var lines [len(invoiceColumns)][]string
	lineCount := 1
	for column, value := range values {
		lines[column] = pdf.SplitText(invoiceText(value), invoiceColumns[column].width)
		lineCount = max(lineCount, len(lines[column]))
	}
	rowHeight := float64(lineCount)*invoiceLine + 3
	if ensureInvoiceRoom(pdf, rowHeight) {
		writeInvoiceTableHeader(pdf)
	}

	x, y := invoiceMargin, pdf.GetY()
	if index%2 == 0 {
		pdf.SetFillColor(247, 249, 252)
		pdf.Rect(x, y, invoiceWidth, rowHeight, "F")
	}
	for column, spec := range invoiceColumns {
		for lineIndex, line := range lines[column] {
			pdf.SetXY(x, y+1.5+float64(lineIndex)*invoiceLine)
			pdf.CellFormat(spec.width, invoiceLine, line, "", 0, spec.align, false, 0, "")
		}
		x += spec.width
	}
	pdf.SetY(y + rowHeight)
}

func writeInvoiceSummary(pdf *fpdf.Fpdf, subtotal, discount, shipping, total int64) {
	rowCount := 3
	if discount > 0 {
		rowCount++
	}
	if shipping > 0 {
		rowCount++
	}
	ensureInvoiceRoom(pdf, 8+float64(rowCount)*8)
	pdf.Ln(8)

	writeRow := func(label, value string, highlight bool) {
		pdf.SetX(invoiceMargin + 89)
		pdf.SetFillColor(237, 243, 250)
		pdf.CellFormat(56, 8, label, "", 0, "L", highlight, 0, "")
		pdf.CellFormat(35, 8, value, "", 1, "R", highlight, 0, "")
	}
	pdf.SetFont("DejaVu", "", 10)
	writeRow("Subtotal", invoiceAmount(subtotal), false)
	if discount > 0 {
		writeRow("Discount", "-"+invoiceAmount(discount), false)
	}
	if shipping > 0 {
		writeRow("Delivery Fee", invoiceAmount(shipping), false)
	}
	// Extract the included GST from the discounted, tax-inclusive total and round to the nearest paise.
	tax := (total*18 + 59) / 118
	writeRow("Tax (18% GST included)", invoiceAmount(tax), false)
	writeRow("Grand Total", invoiceAmount(total), true)
}

func ensureInvoiceRoom(pdf *fpdf.Fpdf, height float64) bool {
	if pdf.GetY()+height <= invoiceBottom {
		return false
	}
	pdf.AddPage()
	return true
}

func invoiceAmount(paise int64) string {
	return fmt.Sprintf("₹%d.%02d", paise/100, paise%100)
}

func invoiceText(text string) string {
	return strings.Map(func(char rune) rune {
		switch {
		case char == '\n':
			return char
		case unicode.IsSpace(char):
			return ' '
		case unicode.IsControl(char):
			return -1
		case char > 0xFFFF:
			// fpdf v0.9 uses a BMP-only glyph-width table.
			return '\uFFFD'
		default:
			return char
		}
	}, text)
}

func invoiceAddress(address string) string {
	var fields map[string]any
	if err := json.Unmarshal([]byte(address), &fields); err != nil || fields == nil {
		return address
	}
	keys := []string{"address", "street", "address_line_1", "address_line_2", "locality", "city", "state", "postal_code", "country"}
	var otherKeys []string
	for key := range fields {
		if !slices.Contains(keys, key) {
			otherKeys = append(otherKeys, key)
		}
	}
	slices.Sort(otherKeys)
	var lines []string
	for _, key := range append(keys, otherKeys...) {
		if value := fields[key]; value != nil {
			if line := strings.TrimSpace(fmt.Sprint(value)); line != "" {
				lines = append(lines, line)
			}
		}
	}
	return strings.Join(lines, "\n")
}
