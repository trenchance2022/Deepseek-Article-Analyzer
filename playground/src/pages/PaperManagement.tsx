/** 论文管理页面 */
import { useState, useEffect, useCallback, useMemo } from 'react';
import { getAllPapers, deletePaper, deletePapersBatch, exportPapersBatch, openPaperDirectory, type PaperInfo, type PaperStatus } from '../api/papersManagement';
import { startExtraction, stopExtraction, startAnalysis } from '../api/extraction';
import { getPaperMarkdown } from '../api/papersManagement';
import { useNavigate } from 'react-router-dom';
import Error from '../components/Error';
import Loading from '../components/Loading';

const PaperManagement = () => {
  const navigate = useNavigate();
  const [papers, setPapers] = useState<PaperInfo[]>([]);
  const [total, setTotal] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize] = useState(10);
  const [statusFilter, setStatusFilter] = useState<PaperStatus | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedMarkdown, setSelectedMarkdown] = useState<string | null>(null);
  const [selectedPaperName, setSelectedPaperName] = useState<string | null>(null);
  const [processingOssKeys, setProcessingOssKeys] = useState<Set<string>>(new Set());
  const [selectedOssKeys, setSelectedOssKeys] = useState<Set<string>>(new Set());
  const [batchDeleting, setBatchDeleting] = useState(false);
  const [batchExporting, setBatchExporting] = useState(false);

  // 加载论文列表
  const loadPapers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const offset = (currentPage - 1) * pageSize;
      const response = await getAllPapers({
        status: statusFilter,
        offset,
        limit: pageSize,
      });
      setPapers(response.items);
      setTotal(response.total);
      setSelectedOssKeys(new Set());
    } catch (err) {
      const errorMessage = err instanceof globalThis.Error ? err.message : String(err ?? '加载论文列表失败');
      setError(errorMessage);
    } finally {
      setLoading(false);
    }
  }, [currentPage, pageSize, statusFilter]);

  useEffect(() => {
    loadPapers();
  }, [loadPapers]);

  const pageOssKeys = useMemo(() => papers.map((paper) => paper.oss_key), [papers]);
  const selectedCount = selectedOssKeys.size;
  const isAllCurrentPageSelected =
    pageOssKeys.length > 0 && pageOssKeys.every((ossKey) => selectedOssKeys.has(ossKey));
  const isSomeCurrentPageSelected =
    pageOssKeys.some((ossKey) => selectedOssKeys.has(ossKey)) && !isAllCurrentPageSelected;

  // 处理分页
  const handlePageChange = (page: number) => {
    setCurrentPage(page);
  };

  // 处理状态筛选
  const handleStatusFilterChange = (status: PaperStatus | undefined) => {
    setStatusFilter(status);
    setCurrentPage(1); // 重置到第一页
  };

  // 切换单篇论文选中状态
  const handleToggleSelect = useCallback((ossKey: string) => {
    setSelectedOssKeys((prev) => {
      const next = new Set(prev);
      if (next.has(ossKey)) {
        next.delete(ossKey);
      } else {
        next.add(ossKey);
      }
      return next;
    });
  }, []);

  // 全选 / 取消全选当前页
  const handleToggleSelectAllCurrentPage = useCallback(() => {
    setSelectedOssKeys((prev) => {
      const allSelected = pageOssKeys.length > 0 && pageOssKeys.every((ossKey) => prev.has(ossKey));
      if (allSelected) {
        const next = new Set(prev);
        pageOssKeys.forEach((ossKey) => next.delete(ossKey));
        return next;
      }
      const next = new Set(prev);
      pageOssKeys.forEach((ossKey) => next.add(ossKey));
      return next;
    });
  }, [pageOssKeys]);

  // 开始提取
  const handleStartExtraction = useCallback(async (ossKey: string) => {
    try {
      setProcessingOssKeys(prev => new Set(prev).add(ossKey));
      await startExtraction(ossKey);
      await loadPapers(); // 刷新列表
    } catch (err) {
      const errorMessage = err instanceof globalThis.Error ? err.message : String(err ?? '启动提取失败');
      setError(errorMessage);
      setProcessingOssKeys(prev => {
        const newSet = new Set(prev);
        newSet.delete(ossKey);
        return newSet;
      });
    }
  }, [loadPapers]);

  // 停止提取
  const handleStopExtraction = useCallback(async (ossKey: string) => {
    try {
      await stopExtraction(ossKey);
      setProcessingOssKeys(prev => {
        const newSet = new Set(prev);
        newSet.delete(ossKey);
        return newSet;
      });
      await loadPapers(); // 刷新列表
    } catch (err) {
      const errorMessage = err instanceof globalThis.Error ? err.message : String(err ?? '停止提取失败');
      setError(errorMessage);
    }
  }, [loadPapers]);

  // 开始分析
  const handleStartAnalysis = useCallback(async (ossKey: string) => {
    try {
      setProcessingOssKeys(prev => new Set(prev).add(ossKey));
      await startAnalysis(ossKey);
      await loadPapers(); // 刷新列表
    } catch (err) {
      const errorMessage = err instanceof globalThis.Error ? err.message : String(err ?? '启动分析失败');
      setError(errorMessage);
      setProcessingOssKeys(prev => {
        const newSet = new Set(prev);
        newSet.delete(ossKey);
        return newSet;
      });
    }
  }, [loadPapers]);

  // 查看分析结果
  const handleViewAnalysis = useCallback((ossKey: string) => {
    navigate(`/analysis/${encodeURIComponent(ossKey)}`);
  }, [navigate]);

  // 打开论文所在目录
  const handleOpenDirectory = useCallback(async (ossKey: string) => {
    try {
      await openPaperDirectory(ossKey);
    } catch (err) {
      const errorMessage = err instanceof globalThis.Error ? err.message : String(err ?? '打开目录失败');
      setError(errorMessage);
    }
  }, []);

  // 删除论文
  const handleDelete = useCallback(async (ossKey: string) => {
    if (!confirm('确定要删除这篇论文吗？')) {
      return;
    }
    try {
      await deletePaper(ossKey);
      await loadPapers(); // 刷新列表
    } catch (err) {
      const errorMessage = err instanceof globalThis.Error ? err.message : String(err ?? '删除失败');
      setError(errorMessage);
    }
  }, [loadPapers]);

  // 批量删除选中的论文
  const handleBatchDelete = useCallback(async () => {
    const ossKeys = Array.from(selectedOssKeys);
    if (ossKeys.length === 0) {
      return;
    }
    if (!confirm(`确定要删除选中的 ${ossKeys.length} 篇论文吗？`)) {
      return;
    }
    setBatchDeleting(true);
    setError(null);
    try {
      await deletePapersBatch(ossKeys);
      await loadPapers();
    } catch (err) {
      const errorMessage = err instanceof globalThis.Error ? err.message : String(err ?? '批量删除失败');
      setError(errorMessage);
    } finally {
      setBatchDeleting(false);
    }
  }, [selectedOssKeys, loadPapers]);

  // 批量导出选中的论文
  const handleBatchExport = useCallback(async () => {
    const ossKeys = Array.from(selectedOssKeys);
    if (ossKeys.length === 0) {
      return;
    }
    setBatchExporting(true);
    setError(null);
    try {
      await exportPapersBatch(ossKeys);
    } catch (err) {
      const errorMessage = err instanceof globalThis.Error ? err.message : String(err ?? '批量导出失败');
      setError(errorMessage);
    } finally {
      setBatchExporting(false);
    }
  }, [selectedOssKeys]);

  // 查看 Markdown
  const handleViewMarkdown = useCallback(async (paper: PaperInfo) => {
    if (paper.markdown_path) {
      try {
        const result = await getPaperMarkdown(paper.oss_key);
        setSelectedMarkdown(result.content);
        setSelectedPaperName(paper.filename);
      } catch (err) {
        const errorMessage = err instanceof globalThis.Error ? err.message : String(err ?? '读取 Markdown 失败');
        setError(errorMessage);
      }
    }
  }, []);

  // 关闭 Markdown 查看
  const handleCloseMarkdown = useCallback(() => {
    setSelectedMarkdown(null);
    setSelectedPaperName(null);
  }, []);

  // 获取状态显示文本
  const getStatusText = (status: PaperStatus) => {
    const statusMap: Record<PaperStatus, string> = {
      uploading: '上传中',
      uploaded: '已上传',
      parsing: '解析中',
      downloading: '下载中',
      extracted: '已提取',
      analyzing: '分析中',
      done: '已完成',
      error: '失败',
    };
    return statusMap[status] || status;
  };

  // 获取状态样式
  const getStatusStyle = (status: PaperStatus) => {
    const styleMap: Record<PaperStatus, string> = {
      uploading: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200',
      uploaded: 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200',
      parsing: 'bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-200',
      downloading: 'bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-200',
      extracted: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200',
      analyzing: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900 dark:text-indigo-200',
      done: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200',
      error: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200',
    };
    return styleMap[status] || 'bg-gray-100 text-gray-800 dark:bg-gray-900 dark:text-gray-200';
  };

  // 判断按钮是否可用
  const canExtract = (status: PaperStatus) => status === 'uploaded' || status === 'error';
  const canAnalyze = (status: PaperStatus) => status === 'extracted';
  const canDelete = (_status: PaperStatus) => true; // 所有状态都可以删除

  // 计算总页数
  const totalPages = Math.ceil(total / pageSize);

  return (
    <div className="p-8">
      <div className="max-w-7xl mx-auto">
        <div className="mb-6">
          <h1 className="text-3xl font-bold text-gray-900 dark:text-white mb-2">
            论文管理
          </h1>
          <p className="text-gray-600 dark:text-gray-400">
            管理所有上传的论文，包括提取、分析和删除操作
          </p>
        </div>

        {error && (
          <div className="mb-6">
            <Error message={error} />
          </div>
        )}

        {/* 状态筛选与批量操作 */}
        <div className="bg-white dark:bg-gray-800 rounded-lg shadow-lg p-6 mb-6">
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-4">
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                状态筛选
              </label>
              <select
                value={statusFilter || ''}
                onChange={(e) => handleStatusFilterChange(e.target.value as PaperStatus || undefined)}
                className="px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent dark:bg-gray-700 dark:text-white"
              >
                <option value="">全部</option>
                <option value="uploading">上传中</option>
                <option value="uploaded">已上传</option>
                <option value="parsing">解析中</option>
                <option value="downloading">下载中</option>
                <option value="extracted">已提取</option>
                <option value="analyzing">分析中</option>
                <option value="done">已完成</option>
                <option value="error">失败</option>
              </select>
              {statusFilter && (
                <button
                  onClick={() => handleStatusFilterChange(undefined)}
                  className="px-4 py-2 bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 rounded-lg hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors"
                >
                  清除筛选
                </button>
              )}
            </div>
            {selectedCount > 0 && (
              <div className="flex items-center gap-3">
                <span className="text-sm text-gray-600 dark:text-gray-400">
                  已选中 {selectedCount} 篇
                </span>
                <button
                  onClick={handleBatchExport}
                  disabled={batchExporting || batchDeleting}
                  className="px-4 py-2 bg-indigo-500 text-white rounded-lg hover:bg-indigo-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  {batchExporting ? '导出中...' : '批量导出'}
                </button>
                <button
                  onClick={handleBatchDelete}
                  disabled={batchDeleting || batchExporting}
                  className="px-4 py-2 bg-red-500 text-white rounded-lg hover:bg-red-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  {batchDeleting ? '删除中...' : '批量删除'}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* 表格 */}
        <div className="bg-white dark:bg-gray-800 rounded-lg shadow-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-50 dark:bg-gray-700">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider w-12">
                    <input
                      type="checkbox"
                      checked={isAllCurrentPageSelected}
                      ref={(el) => {
                        if (el) {
                          el.indeterminate = isSomeCurrentPageSelected;
                        }
                      }}
                      onChange={handleToggleSelectAllCurrentPage}
                      disabled={papers.length === 0 || loading}
                      className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 disabled:opacity-50"
                      title="全选当前页"
                    />
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">
                    ID
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">
                    名称
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">
                    状态
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">
                    创建时间
                  </th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">
                    操作
                  </th>
                </tr>
              </thead>
              <tbody className="bg-white dark:bg-gray-800 divide-y divide-gray-200 dark:divide-gray-700">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-12 text-center">
                      <Loading />
                    </td>
                  </tr>
                ) : papers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-12 text-center text-gray-500 dark:text-gray-400">
                      暂无数据
                    </td>
                  </tr>
                ) : (
                  papers.map((paper, index) => {
                    const isProcessing = processingOssKeys.has(paper.oss_key);
                    const canExtractNow = canExtract(paper.status) && !isProcessing;
                    const canAnalyzeNow = canAnalyze(paper.status) && !isProcessing;
                    const isExtracting = paper.status === 'parsing' || paper.status === 'downloading';
                    const isSelected = selectedOssKeys.has(paper.oss_key);

                    return (
                      <tr key={paper.oss_key} className="hover:bg-gray-50 dark:hover:bg-gray-700">
                        <td className="px-4 py-4 whitespace-nowrap">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => handleToggleSelect(paper.oss_key)}
                            className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                          />
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900 dark:text-white">
                          {(currentPage - 1) * pageSize + index + 1}
                        </td>
                        <td className="px-6 py-4">
                          <div className="text-sm font-medium text-gray-900 dark:text-white truncate max-w-xs">
                            {paper.filename}
                          </div>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <span className={`px-2 py-1 rounded text-xs font-medium ${getStatusStyle(paper.status)}`}>
                            {getStatusText(paper.status)}
                          </span>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500 dark:text-gray-400">
                          {paper.uploaded_at
                            ? new Date(paper.uploaded_at).toLocaleString('zh-CN')
                            : '未知时间'}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                          <div className="flex items-center justify-end space-x-2">
                            {canExtractNow && (
                              <button
                                onClick={() => handleStartExtraction(paper.oss_key)}
                                className="px-3 py-1 bg-blue-500 text-white rounded hover:bg-blue-600 transition-colors text-xs"
                              >
                                {paper.status === 'error' ? '重新提取' : '提取'}
                              </button>
                            )}
                            {isExtracting && (
                              <button
                                onClick={() => handleStopExtraction(paper.oss_key)}
                                className="px-3 py-1 bg-red-500 text-white rounded hover:bg-red-600 transition-colors text-xs"
                              >
                                停止
                              </button>
                            )}
                            {canAnalyzeNow && (
                              <button
                                onClick={() => handleStartAnalysis(paper.oss_key)}
                                className="px-3 py-1 bg-green-500 text-white rounded hover:bg-green-600 transition-colors text-xs"
                              >
                                分析
                              </button>
                            )}
                            {paper.status === 'extracted' && paper.markdown_path && (
                              <button
                                onClick={() => handleViewMarkdown(paper)}
                                className="px-3 py-1 bg-purple-500 text-white rounded hover:bg-purple-600 transition-colors text-xs"
                              >
                                查看提取结果
                              </button>
                            )}
                            {paper.task_id && (
                              <button
                                onClick={() => handleOpenDirectory(paper.oss_key)}
                                className="px-3 py-1 bg-amber-500 text-white rounded hover:bg-amber-600 transition-colors text-xs"
                              >
                                打开目录
                              </button>
                            )}
                            {paper.status === 'done' && (paper.analysis_results_path || (paper as any).analysis_results) && (
                              <button
                                onClick={() => handleViewAnalysis(paper.oss_key)}
                                className="px-3 py-1 bg-teal-500 text-white rounded hover:bg-teal-600 transition-colors text-xs"
                              >
                                查看分析结果
                              </button>
                            )}
                            {canDelete(paper.status) && (
                              <button
                                onClick={() => handleDelete(paper.oss_key)}
                                className="px-3 py-1 bg-red-500 text-white rounded hover:bg-red-600 transition-colors text-xs"
                              >
                                删除
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* 分页 */}
          {totalPages > 1 && (
            <div className="px-6 py-4 border-t border-gray-200 dark:border-gray-700 flex items-center justify-between">
              <div className="text-sm text-gray-700 dark:text-gray-300">
                共 {total} 条
              </div>
              <div className="flex items-center space-x-2">
                <button
                  onClick={() => handlePageChange(currentPage - 1)}
                  disabled={currentPage === 1}
                  className="px-3 py-1 border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  上一页
                </button>
                {Array.from({ length: Math.min(7, totalPages) }, (_, i) => {
                  let pageNum: number;
                  if (totalPages <= 7) {
                    pageNum = i + 1;
                  } else if (currentPage <= 4) {
                    pageNum = i + 1;
                  } else if (currentPage >= totalPages - 3) {
                    pageNum = totalPages - 6 + i;
                  } else {
                    pageNum = currentPage - 3 + i;
                  }
                  return (
                    <button
                      key={pageNum}
                      onClick={() => handlePageChange(pageNum)}
                      className={`px-3 py-1 border rounded transition-colors ${
                        currentPage === pageNum
                          ? 'bg-blue-500 text-white border-blue-500'
                          : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 border-gray-300 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-700'
                      }`}
                    >
                      {pageNum}
                    </button>
                  );
                })}
                <button
                  onClick={() => handlePageChange(currentPage + 1)}
                  disabled={currentPage === totalPages}
                  className="px-3 py-1 border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  下一页
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Markdown 查看模态框 */}
        {selectedMarkdown && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
            <div className="bg-white dark:bg-gray-800 rounded-lg shadow-xl max-w-4xl w-full max-h-[90vh] flex flex-col">
              <div className="flex items-center justify-between p-4 border-b border-gray-200 dark:border-gray-700">
                <h3 className="text-lg font-semibold text-gray-900 dark:text-white truncate">
                  {selectedPaperName}
                </h3>
                <button
                  onClick={handleCloseMarkdown}
                  className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
                >
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
              <div className="flex-1 overflow-auto p-6">
                <div className="prose prose-sm dark:prose-invert max-w-none">
                  <pre className="whitespace-pre-wrap text-sm text-gray-800 dark:text-gray-200 font-mono">
                    {selectedMarkdown}
                  </pre>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default PaperManagement;

