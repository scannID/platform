import { useMemo, useState } from 'react'
import { PaginationBar } from '../components/PaginationBar'
import { usePagination } from '../hooks/usePagination'
import { buildReportData } from '../lib/orderAnalytics'
import { currency } from '../lib/money'
import type { Business, Order } from '../api/types'
import { StatusBadge } from './OrderBadges'
import { Sparkline } from './Sparkline'

export function ReportsPage({ business, orders }: { business: Business; orders: Order[] }) {
  const [timeRange, setTimeRange] = useState<'today' | 'week' | 'month' | 'all'>('week')
  const [selectedStatus, setSelectedStatus] = useState<'Pending' | 'Preparing' | 'Ready' | 'Completed' | 'Cancelled'>('Pending')

  const reportData = useMemo(() => buildReportData(orders, timeRange), [orders, timeRange])

  const totalOrders = reportData.totalOrders
  const totalRevenue = reportData.totalRevenue
  const totalCogs = reportData.totalCogs
  const grossProfit = reportData.grossProfit
  const marginPercent = reportData.marginPercent
  const averageOrderValue = totalOrders > 0 ? totalRevenue / totalOrders : 0
  const completedOrders = reportData.completedOrders
  const completionRate = totalOrders > 0 ? (completedOrders / totalOrders) * 100 : 0
  const itemSales = reportData.itemSales
  const itemsPagination = usePagination(itemSales, {
    initialPageSize: 10,
    resetKey: timeRange,
  })
  const { pageItems: pagedItemSales } = itemsPagination
  const paymentBreakdown = reportData.paymentBreakdown
  const statusBreakdown = reportData.statusBreakdown
  const ordersByStatus = reportData.ordersByStatus
  const statusOrders = ordersByStatus[selectedStatus] ?? []
  const statusOrdersPagination = usePagination(statusOrders, {
    initialPageSize: 10,
    resetKey: `${timeRange}|${selectedStatus}`,
  })
  const paymentTotal = paymentBreakdown.Paid + paymentBreakdown.Unpaid + paymentBreakdown.Refunded

  return (
    <section className="reports-page">
      <div className="reports-filters">
        <div className="range-tabs" aria-label="Time range">
          {([
            ['today', 'Today'],
            ['week', 'Last 7 days'],
            ['month', 'This month'],
            ['all', 'All time'],
          ] as const).map(([value, label]) => (
            <button
              key={value}
              className={timeRange === value ? 'active' : ''}
              type="button"
              onClick={() => setTimeRange(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <section className="metric-grid" aria-label="Sales metrics">
        <div>
          <span>TOTAL REVENUE</span>
          <strong className="report-metric-accent">{currency(totalRevenue)}</strong>
          <span className="report-metric-hint">Paid orders · {business.name}</span>
          <Sparkline data={reportData.revenueTrend} color="var(--primary)" />
        </div>
        <div>
          <span>COGS</span>
          <strong className="report-metric-muted">{currency(totalCogs)}</strong>
          <span className="report-metric-hint">Recipe cost on paid sales</span>
          <Sparkline data={reportData.cogsTrend} color="var(--muted-foreground)" />
        </div>
        <div>
          <span>GROSS PROFIT</span>
          <strong className={grossProfit >= 0 ? 'report-metric-accent' : 'report-metric-danger'}>{currency(grossProfit)}</strong>
          <span className="report-metric-hint">Margin {marginPercent.toFixed(1)}%</span>
          <Sparkline data={reportData.profitTrend} color={grossProfit >= 0 ? 'var(--primary)' : 'var(--destructive)'} />
        </div>
        <div>
          <span>TOTAL ORDERS</span>
          <strong>{totalOrders}</strong>
          <span className="report-metric-hint">All statuses</span>
          <Sparkline data={reportData.ordersTrend} color="var(--foreground)" />
        </div>
        <div>
          <span>AVG ORDER VALUE</span>
          <strong>{currency(averageOrderValue)}</strong>
          <span className="report-metric-hint">Per order</span>
          <Sparkline data={reportData.avgOrderTrend} color="var(--secondary)" />
        </div>
        <div>
          <span>COMPLETION RATE</span>
          <strong>{completionRate.toFixed(1)}%</strong>
          <span className="report-metric-hint">{completedOrders} completed</span>
          <Sparkline data={reportData.completionTrend} color="var(--primary)" />
        </div>
      </section>

      <div className="reports-grid">
        <div className="report-card">
          <div className="report-card-head">
            <h3>Top Selling Items</h3>
            <span>{itemSales.length} items</span>
          </div>
          <div className="report-card-body">
            {itemSales.length > 0 ? (
              <>
                <div className="report-list">
                  {pagedItemSales.map((item, index) => (
                    <div key={item.name} className="report-list-item">
                      <div className="report-list-rank">
                        {itemsPagination.firstItem + index}
                      </div>
                      <div className="report-list-details">
                        <strong>{item.name}</strong>
                        <span>
                          {item.quantity} sold · cost {currency(item.cogs)} · profit {currency(item.profit)}
                        </span>
                      </div>
                      <strong className="report-list-value">{currency(item.revenue)}</strong>
                    </div>
                  ))}
                </div>
                <PaginationBar pagination={itemsPagination} hideWhenEmpty={false} />
              </>
            ) : (
              <p className="report-empty">No sales data available for this period.</p>
            )}
          </div>
        </div>

        <div className="report-card">
          <div className="report-card-head">
            <h3>Payment Status</h3>
            <span>{currency(paymentTotal)}</span>
          </div>
          <div className="report-card-body">
            <div className="report-breakdown">
              {(['Paid', 'Unpaid', 'Refunded'] as const).map((status) => (
                paymentBreakdown[status] > 0 || status !== 'Refunded' ? (
                  <div className="report-breakdown-item" key={status}>
                    <div className="report-breakdown-bar">
                      <div
                        className={'report-breakdown-fill ' + status.toLowerCase()}
                        style={{ width: (paymentTotal > 0 ? (paymentBreakdown[status] / paymentTotal) * 100 : 0) + '%' }}
                      />
                    </div>
                    <div className="report-breakdown-details">
                      <span>{status}</span>
                      <strong>{currency(paymentBreakdown[status])}</strong>
                    </div>
                  </div>
                ) : null
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="report-card">
        <div className="report-card-head">
          <h3>Orders by Status</h3>
          <span>{totalOrders} orders</span>
        </div>
        <div className="report-card-body">
          <div className="report-status-tabs">
            {(Object.keys(statusBreakdown) as Array<keyof typeof statusBreakdown>).map((status) => (
              <button
                key={status}
                type="button"
                className={selectedStatus === status ? 'active' : ''}
                onClick={() => setSelectedStatus(status)}
              >
                <StatusBadge status={status} />
                <strong>{statusBreakdown[status]}</strong>
              </button>
            ))}
          </div>
          <div className="report-orders-list">
            {statusOrdersPagination.pageItems.length > 0 ? (
              <>
                {statusOrdersPagination.pageItems.map((order) => (
                  <div key={order.id} className="report-order-item">
                    <div className="report-order-inline">
                      <strong>{order.id}</strong>
                      <span className="report-order-customer">{order.customer}</span>
                      <div className="report-order-items">
                        {order.items.map((item, idx) => (
                          <span key={idx} className="report-order-chip">{item}</span>
                        ))}
                      </div>
                      <span className="report-order-total">{currency(order.total)}</span>
                    </div>
                  </div>
                ))}
                <PaginationBar pagination={statusOrdersPagination} hideWhenEmpty={false} />
              </>
            ) : (
              <p className="report-empty">No {selectedStatus.toLowerCase()} orders for this period.</p>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}


